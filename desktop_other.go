//go:build !windows

package main

import (
	"errors"
	"fmt"
	"os"
)

func openDesktop(_ string) error {
	return errors.New("Use --serve to test in a browser on this computer.")
}

func showStartupError(message string) {
	fmt.Fprintln(os.Stderr, message)
}
