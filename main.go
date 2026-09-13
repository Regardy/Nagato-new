package main

import (
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
)

func main() {
	// Flag parser dari terminal
	query := flag.String("query", "", "Judul lagu / artist")
	outputDir := flag.String("output", "./downloads", "Folder simpan file")
	flag.Parse()

	if *query == "" {
		log.Fatal("Query tidak boleh kosong")
	}

	// Buat direktori downloads kalau belum ada
	if err := os.MkdirAll(*outputDir, os.ModePerm); err != nil {
		log.Fatalf("Gagal buat folder: %v", err)
	}

	// TODO: Panggil logic flacidal-core / soulseek di sini
	// Misal proses pencarian & download selesai, hasil file dinamai berdasarkan query:
	fileName := fmt.Sprintf("%s.flac", *query)
	finalPath, _ := filepath.Abs(filepath.Join(*outputDir, fileName))

	// SIMULASI: Buat file dummy FLAC (nanti diganti logic download asli)
	_ = os.WriteFile(finalPath, []byte("audio-data-flac"), 0644)

	// CRITICAL: Output HANYA path file akhir ke stdout biar bisa dibaca Node.js
	fmt.Print(finalPath)
}
