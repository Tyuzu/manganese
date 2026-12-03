package handlers

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
)

var safeFilenamePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9._ -]{0,180}$`)

func decodeDataURLForValidation(dataURL string) ([]byte, string, error) {
	trimmed := strings.TrimSpace(dataURL)
	if trimmed == "" {
		return nil, "", fmt.Errorf("empty data URL")
	}
	mime := ""
	payload := trimmed
	if comma := strings.Index(payload, ","); comma >= 0 {
		header := payload[:comma]
		payload = payload[comma+1:]
		if strings.HasPrefix(header, "data:") {
			parts := strings.SplitN(strings.TrimPrefix(header, "data:"), ";", 2)
			mime = strings.ToLower(strings.TrimSpace(parts[0]))
		}
	}
	decoded, err := base64.StdEncoding.DecodeString(payload)
	if err != nil {
		decoded, err = base64.RawStdEncoding.DecodeString(payload)
	}
	if err != nil {
		return nil, "", fmt.Errorf("invalid base64 payload")
	}
	if mime == "" {
		mime = http.DetectContentType(decoded)
	}
	return decoded, mime, nil
}

func validateFilename(name string) (string, error) {
	name = strings.TrimSpace(filepath.Base(name))
	if name == "" || strings.ContainsRune(name, '\x00') || name == "." || name == ".." {
		return "", fmt.Errorf("invalid filename")
	}
	if !safeFilenamePattern.MatchString(name) {
		return "", fmt.Errorf("filename contains unsupported characters")
	}
	return name, nil
}

func validateMediaRequest(req mediaRequest) error {
	name, err := validateFilename(req.FileName)
	if err != nil {
		return err
	}
	req.FileName = name
	if len(req.Metadata) > 100 {
		return fmt.Errorf("too many metadata fields")
	}
	if req.DataURL == "" {
		return nil
	}
	payload, mime, err := decodeDataURLForValidation(req.DataURL)
	if err != nil {
		return err
	}
	if len(payload) > 100<<20 {
		return fmt.Errorf("media payload exceeds 100 MB")
	}

	ext := strings.ToLower(filepath.Ext(name))
	switch req.MediaType {
	case "image", "scan":
		if !strings.HasPrefix(mime, "image/") || mime == "image/svg+xml" {
			return fmt.Errorf("unsupported image type")
		}
		cfg, _, err := image.DecodeConfig(bytes.NewReader(payload))
		if err != nil {
			return fmt.Errorf("invalid or unsupported image")
		}
		if cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 7680 || cfg.Height > 4320 {
			return fmt.Errorf("image dimensions are outside allowed limits")
		}
		if ext != "" && ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".gif" && ext != ".webp" {
			return fmt.Errorf("unsupported image filename extension")
		}
	case "pdf", "document":
		if len(payload) < 5 || !bytes.Equal(payload[:5], []byte("%PDF-")) {
			return fmt.Errorf("unsupported PDF type")
		}
		if ext != "" && ext != ".pdf" {
			return fmt.Errorf("unsupported PDF filename extension")
		}
	case "video", "media":
		if ext != "" && ext != ".mp4" && ext != ".mov" && ext != ".webm" && ext != ".mkv" && ext != ".avi" {
			return fmt.Errorf("unsupported video filename extension")
		}
		if len(payload) < 12 {
			return fmt.Errorf("video payload is too small")
		}
	default:
		return fmt.Errorf("unsupported media type")
	}
	return nil
}
