package main

import (
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"time"

	// Library client Soulseek P2P
	"github.com/akoenig/slsk"
)

func main() {
	query := flag.String("query", "", "Judul lagu")
	outputDir := flag.String("output", "./downloads", "Folder output")
	flag.Parse()

	if *query == "" {
		os.Exit(1)
	}

	_ = os.MkdirAll(*outputDir, os.ModePerm)

	// 1. Konek ke server Soulseek (pake kredensial guest/bebas)
	client, err := slsk.Connect("slsk_bot_user", "slsk_bot_pass")
	if err != nil {
		log.Fatalf("Gagal konek ke Soulseek: %v", err)
	}
	defer client.Disconnect()

	// 2. Search lagu di jaringan P2P
	results, err := client.Search(*query, 5*time.Second)
	if err != nil || len(results) == 0 {
		log.Fatalf("Lagu tidak ditemukan")
	}

	// 3. Filter ambil file berformat FLAC
	var targetFile *slsk.File
	for _, res := range results {
		for _, file := range res.Files {
			if strings.HasSuffix(strings.ToLower(file.Filename), ".flac") {
				targetFile = &file
				break
			}
		}
		if targetFile != nil {
			break
		}
	}

	if targetFile == nil {
		log.Fatalf("File FLAC tidak ditemukan untuk query ini")
	}

	// 4. Process Download File Asli
	fileName := fmt.Sprintf("%s.flac", *query)
	finalPath, _ := filepath.Abs(filepath.Join(*outputDir, fileName))

	err = client.Download(targetFile, finalPath)
	if err != nil {
		log.Fatalf("Gagal download: %v", err)
	}

	// 5. Output path file asli ke stdout
	fmt.Print(finalPath)
}
