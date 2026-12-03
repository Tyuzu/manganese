package main

import (
	"log"

	"nae/internal/app"
	"nae/internal/config"
)

func main() {
	cfg, err := config.Default()
	if err != nil {
		log.Fatalf("invalid configuration: %v", err)
	}
	if err := app.Start(cfg); err != nil {
		panic(err)
	}
}
