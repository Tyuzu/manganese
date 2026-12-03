package handlers

import (
	"context"
	"os"
	"path/filepath"
	"sync"
	"time"
)

var (
	exportJobs                  sync.Map
	exportLifecycleMu           sync.RWMutex
	exportJobTTL                = 24 * time.Hour
	exportContext, exportCancel = context.WithCancel(context.Background())
)

func ConfigureExportLifecycle(ttl time.Duration) {
	if ttl <= 0 {
		ttl = 24 * time.Hour
	}
	exportLifecycleMu.Lock()
	exportJobTTL = ttl
	exportLifecycleMu.Unlock()
}

func ExportContext() context.Context {
	return exportContext
}

func ShutdownExports() {
	exportCancel()
	exportJobs.Range(func(key, value interface{}) bool {
		if job, ok := value.(*exportJob); ok && job != nil {
			job.update("cancelled", "Server shutdown cancelled export", "", "server shutdown", 0)
			if job.Output != "" {
				_ = os.Remove(job.Output)
			}
		}
		exportJobs.Delete(key)
		return true
	})
	_ = os.RemoveAll(filepath.Join(os.TempDir(), "dolomite-exports"))
}

type exportJob struct {
	mu        sync.RWMutex
	ID        string    `json:"id"`
	Status    string    `json:"status"`
	Message   string    `json:"message"`
	FileName  string    `json:"fileName"`
	Output    string    `json:"output,omitempty"`
	Progress  float64   `json:"progress"`
	Error     string    `json:"error,omitempty"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func (j *exportJob) update(status, message, output, errStr string, progress float64) {
	j.mu.Lock()
	defer j.mu.Unlock()
	j.Status = status
	j.Message = message
	if output != "" {
		j.Output = output
	}
	if errStr != "" {
		j.Error = errStr
	}
	j.Progress = progress
	j.UpdatedAt = time.Now()
}

func (j *exportJob) snapshot() exportJob {
	j.mu.RLock()
	defer j.mu.RUnlock()
	return exportJob{
		ID: j.ID, Status: j.Status, Message: j.Message, FileName: j.FileName,
		Output: j.Output, Progress: j.Progress, Error: j.Error,
		CreatedAt: j.CreatedAt, UpdatedAt: j.UpdatedAt,
	}
}

func getExportJobStatus(jobID string) (exportJob, bool) {
	value, ok := exportJobs.Load(jobID)
	if !ok {
		return exportJob{}, false
	}
	job, ok := value.(*exportJob)
	if !ok || job == nil {
		return exportJob{}, false
	}
	return job.snapshot(), true
}

func init() {
	go cleanupExportJobsAndFiles()
}

func cleanupExportJobsAndFiles() {
	ticker := time.NewTicker(time.Hour)
	defer ticker.Stop()
	for now := range ticker.C {
		exportLifecycleMu.RLock()
		ttl := exportJobTTL
		exportLifecycleMu.RUnlock()
		exportJobs.Range(func(key, value interface{}) bool {
			job, ok := value.(*exportJob)
			if ok && now.Sub(job.snapshot().UpdatedAt) > ttl {
				if job.Output != "" {
					_ = os.Remove(job.Output)
				}
				exportJobs.Delete(key)
			}
			return true
		})
		dir := ensureExportDirectory()
		entries, err := os.ReadDir(dir)
		if err == nil {
			for _, entry := range entries {
				info, err := entry.Info()
				if err == nil && now.Sub(info.ModTime()) > ttl {
					_ = os.Remove(filepath.Join(dir, entry.Name()))
				}
			}
		}
	}
}
