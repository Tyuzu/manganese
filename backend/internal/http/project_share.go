package httpx

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/julienschmidt/httprouter"
)

var sharedProjects = struct {
	sync.RWMutex
	items map[string]sharedProject
}{items: make(map[string]sharedProject)}

type sharedProject struct {
	CreatedAt time.Time `json:"createdAt"`
	Payload   json.RawMessage `json:"payload"`
}

func randomShareID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}

func ShareProject(w http.ResponseWriter, r *http.Request, _ httprouter.Params) {
	body, err := io.ReadAll(io.LimitReader(r.Body, 40<<20))
	if err != nil || len(body) == 0 {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid project payload"})
		return
	}
	var payload json.RawMessage
	if err := json.Unmarshal(body, &payload); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Invalid project JSON"})
		return
	}
	id, err := randomShareID()
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "Could not create share link"})
		return
	}
	sharedProjects.Lock()
	sharedProjects.items[id] = sharedProject{CreatedAt: time.Now(), Payload: payload}
	sharedProjects.Unlock()
	writeJSON(w, http.StatusCreated, map[string]string{"id": id, "url": "/image-studio?project=" + id})
}

func GetSharedProject(w http.ResponseWriter, r *http.Request, params httprouter.Params) {
	sharedProjects.RLock()
	project, found := sharedProjects.items[params.ByName("id")]
	sharedProjects.RUnlock()
	if !found {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "Shared project not found"})
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(project.Payload)
}
