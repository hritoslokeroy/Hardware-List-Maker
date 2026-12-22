package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"time"
)

const productName = "Kitchen Hardware Maker"
const version = "2.8.0"

//go:embed web
var appFiles embed.FS

func main() {
	serve := flag.Bool("serve", false, "serve the editor for browser testing")
	port := flag.Int("port", 43149, "local HTTP port (0 chooses a free port)")
	flag.Parse()
	if err := run(*serve, *port); err != nil {
		if *serve {
			fmt.Fprintln(os.Stderr, err)
		} else {
			showStartupError(err.Error())
		}
		os.Exit(1)
	}
}

func run(serve bool, port int) error {
	web, err := fs.Sub(appFiles, "web")
	if err != nil {
		return err
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:"+strconv.Itoa(port))
	if err != nil {
		return fmt.Errorf("The app could not start on local port %d. Close any open copy and try again. %w", port, err)
	}
	server := &http.Server{
		Handler:           handler(web, listener.Addr().String()),
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       30 * time.Second,
		MaxHeaderBytes:    16 * 1024,
	}
	defer server.Close()
	url := "http://" + listener.Addr().String()
	if !serve {
		go server.Serve(listener)
		return openDesktop(url)
	}

	fmt.Println(productName + " " + version + " at " + url)
	stop, cancel := signal.NotifyContext(context.Background(), os.Interrupt)
	defer cancel()
	go func() {
		<-stop.Done()
		ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		server.Shutdown(ctx)
	}()
	if err := server.Serve(listener); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func handler(web fs.FS, host string) http.Handler {
	files := http.FileServerFS(web)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Host != host {
			http.Error(w, "Open the app from its local address.", http.StatusForbidden)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			w.Header().Set("Allow", "GET, HEAD")
			http.Error(w, "Method unavailable.", http.StatusMethodNotAllowed)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy",
			"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; img-src 'self' data: blob:; "+
				"connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
		if r.URL.Path == "/api/status" {
			available := true
			for _, name := range []string{"eng.traineddata.gz", "ben.traineddata.gz",
				"tesseract-core-lstm.wasm.js", "tesseract.esm.min.js", "worker.min.js"} {
				if _, err := fs.Stat(web, "vendor/ocr/"+name); err != nil {
					available = false
					break
				}
			}
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(map[string]any{"version": version, "ocrAvailable": available})
			return
		}
		files.ServeHTTP(w, r)
	})
}
