package handlers

import (
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/julienschmidt/httprouter"
)

func tinyPNGDataURL() string {
	// 1x1 transparent PNG.
	png := []byte("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89")
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(png)
}

func TestValidateMediaRequestTable(t *testing.T) {
	validPNG := tinyPNGDataURL()
	tests := []struct {
		name    string
		req     mediaRequest
		wantErr bool
	}{
		{"valid image", mediaRequest{MediaType: "image", FileName: "photo.png", DataURL: validPNG, Metadata: map[string]interface{}{}}, false},
		{"bad filename", mediaRequest{MediaType: "image", FileName: "bad?.png", DataURL: validPNG}, true},
		{"unsupported image extension", mediaRequest{MediaType: "image", FileName: "photo.exe", DataURL: validPNG}, true},
		{"valid pdf", mediaRequest{MediaType: "pdf", FileName: "document.pdf", DataURL: "data:application/pdf;base64," + base64.StdEncoding.EncodeToString([]byte("%PDF-1.7 test"))}, false},
		{"invalid pdf", mediaRequest{MediaType: "pdf", FileName: "document.pdf", DataURL: "data:application/pdf;base64,aGVsbG8="}, true},
		{"valid video extension", mediaRequest{MediaType: "video", FileName: "clip.mp4", DataURL: "data:video/mp4;base64," + base64.StdEncoding.EncodeToString(make([]byte, 24))}, false},
		{"unsupported media type", mediaRequest{MediaType: "audio", FileName: "clip.mp3", DataURL: "data:audio/mpeg;base64,aGVsbG8="}, true},
		{"too many metadata fields", mediaRequest{MediaType: "video", FileName: "clip.mp4", Metadata: func() map[string]interface{} {
			m := map[string]interface{}{}
			for i := 0; i < 101; i++ {
				m[string(rune(i))] = i
			}
			return m
		}()}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateMediaRequest(tt.req)
			if (err != nil) != tt.wantErr {
				t.Fatalf("validateMediaRequest() err=%v, wantErr=%v", err, tt.wantErr)
			}
		})
	}
}

func TestExportJobStatusFlow(t *testing.T) {
	job := &exportJob{ID: "test-job", Status: "queued", FileName: "clip.mp4", Progress: 0}
	exportJobs.Store(job.ID, job)
	defer exportJobs.Delete(job.ID)

	steps := []struct {
		status, message string
		progress        float64
	}{
		{"processing", "Rendering", 35},
		{"completed", "Done", 100},
	}
	for _, step := range steps {
		job.update(step.status, step.message, "", "", step.progress)
		got, ok := getExportJobStatus(job.ID)
		if !ok || got.Status != step.status || got.Progress != step.progress {
			t.Fatalf("unexpected job snapshot: status=%q progress=%v ok=%v", got.Status, got.Progress, ok)
		}
	}

	job.update("failed", "ffmpeg failed", "", "ffmpeg failed", 0)
	got, ok := getExportJobStatus(job.ID)
	if !ok || got.Status != "failed" || got.Error == "" {
		t.Fatalf("unexpected failed snapshot: status=%q error=%q ok=%v", got.Status, got.Error, ok)
	}
}

func TestStatusAndDownloadPaths(t *testing.T) {
	job := &exportJob{ID: "download-job", Status: "completed", FileName: "clip.mp4", Output: "", Progress: 100}
	exportJobs.Store(job.ID, job)
	defer exportJobs.Delete(job.ID)

	t.Run("missing status job", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/video/status?jobId=missing", nil)
		res := httptest.NewRecorder()
		HandleVideoExportStatus(res, req, httprouter.Params{})
		if res.Code != http.StatusNotFound {
			t.Fatalf("got %d, want 404", res.Code)
		}
	})

	t.Run("valid status", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/video/status?jobId=download-job", nil)
		res := httptest.NewRecorder()
		HandleVideoExportStatus(res, req, httprouter.Params{})
		if res.Code != http.StatusOK || !strings.Contains(res.Body.String(), `"status":"completed"`) {
			t.Fatalf("got %d %s", res.Code, res.Body.String())
		}
	})

	t.Run("missing download path", func(t *testing.T) {
		req := httptest.NewRequest(http.MethodGet, "/api/v1/video/download", nil)
		res := httptest.NewRecorder()
		HandleVideoDownload(res, req, httprouter.Params{})
		if res.Code != http.StatusBadRequest {
			t.Fatalf("got %d, want 400", res.Code)
		}
	})

	t.Run("download file", func(t *testing.T) {
		path := filepath.Join(ensureExportDirectory(), "dolomite-test-download.mp4")
		if err := os.WriteFile(path, []byte("test-video"), 0o644); err != nil {
			t.Fatal(err)
		}
		defer os.Remove(path)
		req := httptest.NewRequest(http.MethodGet, "/api/v1/video/download?path="+path, nil)
		res := httptest.NewRecorder()
		HandleVideoDownload(res, req, httprouter.Params{})
		if res.Code != http.StatusOK {
			t.Fatalf("got %d, want 200", res.Code)
		}
		if res.Header().Get("Content-Disposition") == "" {
			t.Fatal("expected attachment disposition")
		}
	})
}

func TestMediaAPIErrorResponses(t *testing.T) {
	tests := []struct {
		name, body string
		wantStatus int
	}{
		{"malformed JSON", `{`, http.StatusBadRequest},
		{"unsafe filename", `{"mediaType":"image","fileName":"bad?.png","dataUrl":""}`, http.StatusBadRequest},
		{"unsupported media", `{"mediaType":"audio","fileName":"clip.mp3","dataUrl":"data:audio/mpeg;base64,aGVsbG8="}`, http.StatusBadRequest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodPost, "/api/v1/media/process", strings.NewReader(tt.body))
			res := httptest.NewRecorder()
			HandleMediaOperation(res, req, "media", "process")
			if res.Code != tt.wantStatus {
				t.Fatalf("got %d, want %d", res.Code, tt.wantStatus)
			}
			if !strings.Contains(res.Header().Get("Content-Type"), "application/json") {
				t.Fatal("expected JSON response")
			}
		})
	}
}
