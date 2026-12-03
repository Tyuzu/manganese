package httpx

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"

	"github.com/julienschmidt/httprouter"
)

type mediaProcessRequest struct {
	Operation string                 `json:"operation"`
	MediaType string                 `json:"mediaType"`
	FileName  string                 `json:"fileName"`
	DataURL   string                 `json:"dataUrl"`
	Mode      string                 `json:"mode"`
	Metadata  map[string]interface{} `json:"metadata"`
}

type mediaProcessResponse struct {
	OK        bool                   `json:"ok"`
	Mode      string                 `json:"mode"`
	Operation string                 `json:"operation"`
	Message   string                 `json:"message"`
	FileName  string                 `json:"fileName"`
	Size      int                    `json:"size"`
	Output    string                 `json:"output,omitempty"`
	Metadata  map[string]interface{} `json:"metadata,omitempty"`
}

func Health(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	writeJSON(w, http.StatusOK, map[string]interface{}{
		"status":    "ok",
		"service":   "dolomite-media-server",
		"checks":    map[string]string{"process": "alive", "http": "ready"},
		"requestId": requestID(r),
	})
}

func Liveness(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(map[string]string{
		"status": "alive",
	})
}

func Readiness(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	w.Header().Set("Content-Type", "application/json")

	_, ffmpegErr := exec.LookPath("ffmpeg")
	ffmpegReady := ffmpegErr == nil

	storageReady := false
	storagePath := filepath.Join(os.TempDir(), "dolomite-exports")
	if err := os.MkdirAll(storagePath, 0o755); err == nil {
		probePath := filepath.Join(storagePath, ".readiness-check")
		if err := os.WriteFile(probePath, []byte("ok"), 0o600); err == nil {
			storageReady = true
			_ = os.Remove(probePath)
		}
	}

	ready := ffmpegReady && storageReady
	status := http.StatusOK
	checks := map[string]interface{}{"http": "ready", "ffmpeg": "ready", "storage": "ready"}
	if !ffmpegReady {
		checks["ffmpeg"] = "unavailable"
	}
	if !storageReady {
		checks["storage"] = "unavailable"
	}
	if !ready {
		status = http.StatusServiceUnavailable
	}
	writeJSON(w, status, map[string]interface{}{
		"status":    map[bool]string{true: "ready", false: "degraded"}[ready],
		"service":   "dolomite-media-server",
		"checks":    checks,
		"requestId": requestID(r),
	})
}

func ProcessMedia(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	processMedia(w, r, "media")
}

func ProcessImage(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	processMedia(w, r, "image")
}

func ProcessVideo(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	processMedia(w, r, "video")
}

func ProcessScan(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	processMedia(w, r, "scan")
}

func ProcessPDF(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	processMedia(w, r, "pdf")
}

func processMedia(w http.ResponseWriter, r *http.Request, mediaType string) {
	var req mediaProcessRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": "Invalid request body"})
		return
	}

	if strings.TrimSpace(req.Operation) == "" {
		req.Operation = "process"
	}
	if strings.TrimSpace(req.Mode) == "" {
		req.Mode = "server"
	}
	if strings.TrimSpace(req.MediaType) == "" {
		req.MediaType = mediaType
	}
	if strings.TrimSpace(req.FileName) == "" {
		req.FileName = fmt.Sprintf("processed-%s.bin", mediaType)
	}

	payloadSize := 0
	if req.DataURL != "" {
		payload := req.DataURL
		if idx := strings.Index(payload, ","); idx >= 0 {
			payload = payload[idx+1:]
		}
		if decoded, err := base64.StdEncoding.DecodeString(payload); err == nil {
			payloadSize = len(decoded)
		} else {
			payloadSize = len(payload)
		}
	}

	response := mediaProcessResponse{
		OK:        true,
		Mode:      req.Mode,
		Operation: req.Operation,
		Message:   fmt.Sprintf("%s request accepted for %s processing on the %s pipeline.", req.Operation, req.MediaType, req.Mode),
		FileName:  req.FileName,
		Size:      payloadSize,
		Metadata:  req.Metadata,
	}
	if req.Mode == "server" {
		response.Output = "server"
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(response)
}

func checkStorageWritable(path string) bool {
	testFile := filepath.Join(path, "test.txt")
	defer os.Remove(testFile) // Clean up the test file afterwards

	// Try to create and remove a test file to check write access
	if err := os.WriteFile(testFile, []byte("test"), 0666); err != nil {
		return false
	}
	return true
}

func PrometheusMetrics(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	w.Header().Set("Content-Type", "text/plain; version=0.0.4")
	_, _ = fmt.Fprintf(w, "# HELP dolomite_http_requests_total Total HTTP requests.\n# TYPE dolomite_http_requests_total counter\ndolomite_http_requests_total %d\n", requestTotal.Load())
	_, _ = fmt.Fprintf(w, "# HELP dolomite_http_errors_total HTTP responses with status 4xx or 5xx.\n# TYPE dolomite_http_errors_total counter\ndolomite_http_errors_total %d\n", errorTotal.Load())
	_, _ = fmt.Fprintf(w, "# HELP dolomite_http_active_requests Currently active HTTP requests.\n# TYPE dolomite_http_active_requests gauge\ndolomite_http_active_requests %d\n", activeRequests.Load())
}
