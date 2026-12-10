package httpx

import (
	stdhttp "net/http"
	"strings"

	"nae/internal/config"
	"nae/internal/handlers"

	"github.com/julienschmidt/httprouter"
)

// NewRouter creates the media-editing API router.
func NewRouter(cfg config.Config) stdhttp.Handler {
	router := httprouter.New()

	router.GET("/health", Health)
	router.GET("/ready", Readiness)
	router.GET("/metrics", PrometheusMetrics)
	router.GET("/api/v1/health", Health)
	router.GET("/api/v1/ready", Readiness)
	router.GET("/api/v1/readiness", Readiness)
	router.POST("/api/v1/login", Login(cfg))
	router.POST("/api/v1/signup", Signup(cfg))
	router.POST("/api/v1/register", Register(cfg))
	router.POST("/api/v1/logout", Logout(cfg))

	auth := Auth(cfg)

	// Unified Media Operations
	router.POST("/api/v1/media/process", auth(ProcessMedia))

	// Image, Scan, PDF Endpoints
	router.POST("/api/v1/image/process", auth(handlers.HandleImageProcess))
	router.POST("/api/v1/scan/process", auth(handlers.HandleScanProcess))
	router.POST("/api/v1/pdf/process", auth(handlers.HandlePDFProcess))

	// Video Endpoints (supporting both /api/video and /api/v1/video prefixes)
	router.POST("/api/v1/video/process", auth(handlers.HandleVideoProcess))
	router.POST("/api/video/process", auth(handlers.HandleVideoProcess))

	router.POST("/api/v1/video/export", auth(handlers.HandleVideoExport))
	router.POST("/api/video/export", auth(handlers.HandleVideoExport))

	router.GET("/api/v1/video/export/status", auth(handlers.HandleVideoExportStatus))
	router.GET("/api/video/export/status", auth(handlers.HandleVideoExportStatus))
	router.GET("/api/v1/video/status", auth(handlers.HandleVideoExportStatus))
	router.GET("/api/video/status", auth(handlers.HandleVideoExportStatus))

	router.GET("/api/v1/video/download", auth(handlers.HandleVideoDownload))
	router.GET("/api/video/download", auth(handlers.HandleVideoDownload))

	// Project Sharing Endpoints
	router.POST("/api/v1/image/projects/share", auth(ShareProject))
	router.GET("/api/v1/image/projects/share/:id", auth(GetSharedProject))

	limited := LimitRequestBody(cfg.MaxRequestBytes, router)
	corsLimited := CORS(cfg.AllowedOrigins, cfg.Environment, limited)
	secured := SecurityHeaders(cfg.Environment, corsLimited)
	return Observability(RateLimit(secured))
}

// LimitRequestBody rejects oversized request bodies before JSON decoding.
func LimitRequestBody(limit int64, next stdhttp.Handler) stdhttp.Handler {
	return stdhttp.HandlerFunc(func(w stdhttp.ResponseWriter, r *stdhttp.Request) {
		endpointLimit := limit
		switch {
		case strings.Contains(r.URL.Path, "/video/"):
			endpointLimit = 250 << 20
		case strings.Contains(r.URL.Path, "/pdf/"):
			endpointLimit = 100 << 20
		case strings.Contains(r.URL.Path, "/scan/"):
			endpointLimit = 50 << 20
		case strings.Contains(r.URL.Path, "/image/"):
			endpointLimit = 40 << 20
		}
		if r.ContentLength > endpointLimit {
			writeJSON(w, stdhttp.StatusRequestEntityTooLarge, map[string]string{"error": "request body too large"})
			return
		}
		r.Body = stdhttp.MaxBytesReader(w, r.Body, endpointLimit)
		next.ServeHTTP(w, r)
	})
}
