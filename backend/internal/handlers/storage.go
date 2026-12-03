package handlers

import (
	"encoding/base64"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

func decodeDataURL(dataURL string) ([]byte, error) {
	trimmed := strings.TrimSpace(dataURL)
	if trimmed == "" {
		return nil, fmt.Errorf("empty data URL")
	}
	payload := trimmed
	if idx := strings.Index(payload, ","); idx >= 0 {
		payload = payload[idx+1:]
	}
	if strings.TrimSpace(payload) == "" {
		return nil, fmt.Errorf("encoded payload is empty")
	}
	if decoded, err := base64.StdEncoding.DecodeString(payload); err == nil {
		return decoded, nil
	}
	return base64.RawStdEncoding.DecodeString(payload)
}

func ensureExportDirectory() string {
	exportDir := filepath.Join(os.TempDir(), "dolomite-exports")
	if err := os.MkdirAll(exportDir, 0o755); err != nil {
		return os.TempDir()
	}
	return exportDir
}

func safeExportName(name string) string {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		trimmed = "dolomite-export.bin"
	}
	trimmed = strings.NewReplacer("/", "-", "\\", "-").Replace(trimmed)
	trimmed = strings.Map(func(r rune) rune {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' || r == '.' {
			return r
		}
		return '-'
	}, trimmed)
	return trimmed
}

func metadataFloat(metadata map[string]interface{}, key string) float64 {
	if metadata == nil {
		return 0
	}
	value, found := metadata[key]
	if !found || value == nil {
		return 0
	}
	switch typed := value.(type) {
	case float64:
		return typed
	case float32:
		return float64(typed)
	case int:
		return float64(typed)
	case int32:
		return float64(typed)
	case int64:
		return float64(typed)
	case string:
		if parsed, err := strconv.ParseFloat(strings.TrimSpace(typed), 64); err == nil {
			return parsed
		}
	}
	return 0
}

func metadataBool(metadata map[string]interface{}, key string) bool {
	if metadata == nil {
		return false
	}
	value, found := metadata[key]
	if !found || value == nil {
		return false
	}
	switch typed := value.(type) {
	case bool:
		return typed
	case string:
		t := strings.TrimSpace(typed)
		return strings.EqualFold(t, "true") || strings.EqualFold(t, "1")
	case float64:
		return typed != 0
	case int:
		return typed != 0
	}
	return false
}

func metadataMap(metadata map[string]interface{}, key string) map[string]interface{} {
	if metadata == nil {
		return nil
	}
	value, found := metadata[key]
	if !found || value == nil {
		return nil
	}
	parsed, ok := value.(map[string]interface{})
	if !ok {
		return nil
	}
	return parsed
}

func normalizeExportExtension(name string, metadata map[string]interface{}, defaultExt string) string {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		trimmed = "dolomite-export" + defaultExt
	}
	ext := filepath.Ext(trimmed)
	if ext == "" {
		ext = defaultExt
	}
	if formatValue, ok := metadata["format"].(string); ok {
		requested := strings.ToLower(strings.TrimSpace(formatValue))
		if requested != "" {
			ext = "." + requested
		}
	}
	base := strings.TrimSuffix(trimmed, filepath.Ext(trimmed))
	return base + ext
}

func serveExportFile(w http.ResponseWriter, r *http.Request, filePath string) {
	cleanPath := filepath.Clean(filePath)
	exportDir := filepath.Clean(ensureExportDirectory())
	relative, err := filepath.Rel(exportDir, cleanPath)
	if strings.TrimSpace(filePath) == "" || err != nil || relative == ".." || strings.HasPrefix(relative, ".."+string(os.PathSeparator)) {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid or missing export file path"})
		return
	}
	fileInfo, err := os.Stat(cleanPath)
	if err != nil || fileInfo.IsDir() {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "exported file not found"})
		return
	}
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filepath.Base(cleanPath)))
	http.ServeFile(w, r, cleanPath)
}
