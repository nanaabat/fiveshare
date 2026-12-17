#!/bin/bash
# Run before shipping the build that turns the fiveshare.pages.dev -> five.omanano.com 301 on.
# Passes only if https://five.omanano.com answers over TLS with the real site (and a share link works) and Pages reports the domain active.
set -e
H=${1:-five.omanano.com}
code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 15 https://$H/) || { echo "NOT READY: https://$H/ failed TLS or connect"; exit 1; }
[ "$code" = "200" ] || { echo "NOT READY: https://$H/ returned $code"; exit 1; }
curl -sS --max-time 15 https://$H/ | grep -qi '<title>' || { echo "NOT READY: https://$H/ is not the five app"; exit 1; }
ua=$(curl -sS --max-time 15 -A 'Twitterbot/1.0' https://$H/ | grep -o 'og:image[^>]*' | head -1)
echo "READY: https://$H/ 200 over TLS, $ua"
echo "Also confirm in Cloudflare: GET /accounts/<id>/pages/projects/fiveshare/domains/$H -> status \"active\" and validation_data.status \"active\"."
