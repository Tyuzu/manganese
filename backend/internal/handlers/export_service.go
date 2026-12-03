package handlers

import (
	"fmt"
	"strings"
	"time"
)

// queueVideoExport creates and starts a background video export job.
func queueVideoExport(req mediaRequest) (mediaResponse, error) {
	if strings.TrimSpace(req.DataURL) == "" {
		return mediaResponse{}, fmt.Errorf("missing source video payload")
	}

	jobID := fmt.Sprintf("video-%d", time.Now().UnixNano())
	job := &exportJob{
		ID: jobID, Status: "queued", Message: "Video export queued on the server.",
		FileName: strings.TrimSpace(req.FileName), CreatedAt: time.Now(), UpdatedAt: time.Now(),
	}
	if job.FileName == "" {
		job.FileName = "dolomite-rendered.mp4"
	}
	exportJobs.Store(jobID, job)

	go func() {
		job.update("processing", "Rendering video on the server…", "", "", 5)
		result, err := processVideoExportWithProgressFFmpeg(job, req)
		if err != nil {
			serverLogger.Error("video_export_failed", "job_id", job.ID, "error", err.Error())
			job.update("failed", "Video rendering failed", "", "Video rendering failed", 0)
			return
		}
		job.update("completed", result.Message, result.Output, "", 100)
	}()

	snap := job.snapshot()
	return mediaResponse{
		OK: true, Mode: req.Mode, Operation: req.Operation,
		Message: "Video export queued on the server.", FileName: snap.FileName,
		Status: snap.Status, JobID: jobID, Progress: snap.Progress, Metadata: req.Metadata,
	}, nil
}
