package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
)

func openDesktop(url string) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()

	appData := os.Getenv("LOCALAPPDATA")
	if appData == "" {
		var err error
		appData, err = os.UserConfigDir()
		if err != nil {
			return fmt.Errorf("Find the project data folder: %w", err)
		}
	}
	profile := filepath.Join(appData, "KitchenHardwareMaker", "WebView2")
	if err := os.MkdirAll(profile, 0700); err != nil {
		return fmt.Errorf("Open the project data folder: %w", err)
	}

	if installed, err := webviewloader.GetInstalledVersion(); err == nil && installed != "" {
		window := webview2.NewWithOptions(webview2.WebViewOptions{
			DataPath:  profile,
			AutoFocus: true,
			WindowOptions: webview2.WindowOptions{
				Title: productName, Width: 1320, Height: 850, Center: true,
			},
		})
		if window != nil {
			defer window.Destroy()
			window.SetSize(780, 510, webview2.HintMin)
			window.Navigate(url)
			window.Run()
			return nil
		}
	}

	verb, _ := windows.UTF16PtrFromString("open")
	address, _ := windows.UTF16PtrFromString(url)
	shell := windows.NewLazySystemDLL("shell32.dll").NewProc("ShellExecuteW")
	result, _, _ := shell.Call(0, uintptr(unsafe.Pointer(verb)), uintptr(unsafe.Pointer(address)), 0, 0, 1)
	if result <= 32 {
		return errors.New("Windows could not open the app window or the default browser.")
	}
	messageBox("The editor is open in your browser. Keep this window open while working, and select OK when you're done.", 0x40)
	return nil
}

func showStartupError(text string) {
	messageBox(text, 0x10)
}

func messageBox(text string, flags uintptr) {
	message, _ := windows.UTF16PtrFromString(text)
	title, _ := windows.UTF16PtrFromString(productName)
	proc := windows.NewLazySystemDLL("user32.dll").NewProc("MessageBoxW")
	proc.Call(0, uintptr(unsafe.Pointer(message)), uintptr(unsafe.Pointer(title)), flags)
}
