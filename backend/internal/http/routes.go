package httpx

import (
	stdhttp "net/http"

	"nae/internal/config"
	"nae/internal/handlers"

	"github.com/julienschmidt/httprouter"
)

// NewRouter creates the media-editing API router.
func NewRouter(cfg config.Config) stdhttp.Handler {
	router := httprouter.New()

	router.GET("/api/v1/health", Health)
	router.POST("/api/v1/login", Login(cfg))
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

	return CORS(cfg.AllowedOrigins, RateLimit(router))
}
