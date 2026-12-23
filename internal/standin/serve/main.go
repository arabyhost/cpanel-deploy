// Command serve runs the stand-in over HTTPS, for the test that puts the finished image in a real pipeline.
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/arabyhost/cpanel-deploy/internal/standin"
)

func main() {
	if len(os.Args) != 5 {
		log.Fatal("usage: serve <address> <certificate> <key> <home>")
	}
	log.Fatal(http.ListenAndServeTLS(os.Args[1], os.Args[2], os.Args[3], &standin.Server{Home: os.Args[4]}))
}
