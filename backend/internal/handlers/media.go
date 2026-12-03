package handlers

import (
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
)

type mediaRequest struct {
	Operation   string                 `json:"operation"`
	MediaType   string                 `json:"mediaType"`
	FileName    string                 `json:"fileName"`
	DataURL     string                 `json:"dataUrl"`
	Mode        string                 `json:"mode"`
	Metadata    map[string]interface{} `json:"metadata"`
	PayloadPath string                 `json:"-"`
}

type mediaResponse struct {
	OK        bool                   `json:"ok"`
	Mode      string                 `json:"mode"`
	Operation string                 `json:"operation"`
	Message   string                 `json:"message"`
	FileName  string                 `json:"fileName"`
	Size      int64                  `json:"size"`
	Output    string                 `json:"output,omitempty"`
	Metadata  map[string]interface{} `json:"metadata,omitempty"`
	Status    string                 `json:"status,omitempty"`
	JobID     string                 `json:"jobId,omitempty"`
	Progress  float64                `json:"progress,omitempty"`
	Error     string                 `json:"error,omitempty"`
}

func writeJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func HandleMediaOperation(w http.ResponseWriter, r *http.Request, mediaType string, fallbackOperation string) {
	var req mediaRequest
	body := r.Body
	if strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		if err := r.ParseMultipartForm(32 << 20); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid multipart request"})
			return
		}
		req.Operation = r.FormValue("operation")
		req.MediaType = r.FormValue("mediaType")
		req.FileName = r.FormValue("fileName")
		req.Mode = r.FormValue("mode")
		if rawMetadata := r.FormValue("metadata"); rawMetadata != "" {
			_ = json.Unmarshal([]byte(rawMetadata), &req.Metadata)
		}
		file, header, err := r.FormFile("file")
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Missing media file"})
			return
		}
		defer file.Close()
		if req.FileName == "" {
			req.FileName = header.Filename
		}
		req.PayloadPath = ""
		maxUpload := int64(40 << 20)
		allowedPrefix := "image/"
		switch mediaType {
		case "video":
			maxUpload = 250 << 20
			allowedPrefix = "video/"
		case "pdf", "document":
			maxUpload = 100 << 20
			allowedPrefix = "application/pdf"
		case "scan":
			maxUpload = 50 << 20
			allowedPrefix = "image/"
		}
		probe := make([]byte, 512)
		n, probeErr := io.ReadFull(file, probe)
		if probeErr != nil && probeErr != io.EOF && probeErr != io.ErrUnexpectedEOF {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Unable to inspect uploaded file"})
			return
		}
		detected := http.DetectContentType(probe[:n])
		if !strings.HasPrefix(detected, allowedPrefix) {
			writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "Unsupported uploaded file type"})
			return
		}
		if header.Size > maxUpload {
			writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "Uploaded file exceeds endpoint limit"})
			return
		}
		req.PayloadPath = ""
		out, err := os.CreateTemp("", "dolomite-upload-*-")
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Unable to create temporary file"})
			return
		}
		req.PayloadPath = out.Name()
		if _, err := out.Write(probe[:n]); err != nil {
			_ = out.Close()
			_ = os.Remove(req.PayloadPath)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Unable to save media upload"})
			return
		}
		if _, err := io.Copy(out, file); err != nil {
			_ = out.Close()
			_ = os.Remove(req.PayloadPath)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Unable to save media upload"})
			return
		}
		if err := out.Close(); err != nil {
			_ = os.Remove(req.PayloadPath)
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Unable to finalize media upload"})
			return
		}
	} else {
		if strings.EqualFold(r.Header.Get("Content-Encoding"), "gzip") {
			reader, err := gzip.NewReader(r.Body)
			if err != nil {
				writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid gzip request body"})
				return
			}
			defer reader.Close()
			body = reader
		}
		if err := json.NewDecoder(body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid request body"})
			return
		}
	}

	if strings.TrimSpace(req.Operation) == "" {
		req.Operation = fallbackOperation
	}
	if strings.TrimSpace(req.Mode) == "" {
		req.Mode = "server"
	}
	if strings.TrimSpace(req.MediaType) == "" {
		req.MediaType = mediaType
	}
	if strings.TrimSpace(req.FileName) == "" {
		req.FileName = fmt.Sprintf("processed-%s.bin", req.MediaType)
	}

	req.FileName = strings.TrimSpace(req.FileName)
	if validatedName, err := validateFilename(req.FileName); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	} else {
		req.FileName = validatedName
	}
	if err := validateMediaRequest(req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
		return
	}

	// Route video exports to the asynchronous or synchronous pipeline.
	if req.MediaType == "video" && (req.Operation == "video-export" || req.Operation == "video-process") {
		if req.Mode == "server" && metadataBool(req.Metadata, "async") {
			result, err := queueVideoExport(req)
			if err != nil {
				writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
				return
			}
			writeJSON(w, http.StatusOK, result)
			return
		}
		result, err := processVideoExportWithProgressFFmpeg(&exportJob{ID: "sync"}, req)
		if err != nil {
			serverLogger.Error("video_export_failed", "request_id", r.Header.Get("X-Request-ID"), "job_id", "sync", "error", err.Error())
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Video rendering failed", "code": "video_render_failed", "requestId": r.Header.Get("X-Request-ID")})
			return
		}
		writeJSON(w, http.StatusOK, result)
		return
	}

	writeJSON(w, http.StatusOK, mediaResponse{
		OK:        true,
		Mode:      req.Mode,
		Operation: req.Operation,
		Message:   fmt.Sprintf("Operation %s accepted for %s.", req.Operation, req.MediaType),
		FileName:  req.FileName,
		Metadata:  req.Metadata,
	})
}
