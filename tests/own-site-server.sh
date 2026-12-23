#!/usr/bin/env bash
# Verdiento — © 2026 Uttam Muthukrishnan. All rights reserved.
# Puts the finished website on a real Apache web server and checks that its rules (hosting/htaccess) do what they say.
# For the automatic checks on GitHub only: it changes the computer's own web server. Runs in seconds.
set -euo pipefail
[ -n "${CI:-}" ] || { echo "Only for the automatic checks on GitHub."; exit 1; }
D=verdiento.example; W=$(mktemp -d)
node scripts/build-site.mjs "$D" | head -1
command -v apache2 >/dev/null || { sudo apt-get update -qq; sudo apt-get install -y -qq apache2 >/dev/null; }
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj "/CN=$D" -addext "subjectAltName=DNS:$D,DNS:www.$D" -keyout "$W/key.pem" -out "$W/cert.pem" 2>/dev/null
sudo mkdir -p /srv/own /etc/ssl/own; sudo cp -r dist/. /srv/own/; sudo cp "$W/key.pem" "$W/cert.pem" /etc/ssl/own/ # the web server can't see /tmp
echo "hidden" | sudo tee /srv/own/.env >/dev/null; sudo mkdir -p /srv/own/.well-known/acme-challenge; echo "proof" | sudo tee /srv/own/.well-known/acme-challenge/ok >/dev/null; sudo chmod -R a+rX /srv/own
sudo tee /etc/apache2/sites-available/own.conf >/dev/null <<CONF
ServerName $D
<Directory /srv/own>
  AllowOverride FileInfo Indexes
  Require all granted
</Directory>
<VirtualHost *:80>
  DocumentRoot /srv/own
</VirtualHost>
<VirtualHost *:443>
  DocumentRoot /srv/own
  SSLEngine on
  SSLCertificateFile /etc/ssl/own/cert.pem
  SSLCertificateKeyFile /etc/ssl/own/key.pem
</VirtualHost>
CONF
sudo a2dissite -q '*' >/dev/null; sudo a2enmod -q rewrite headers ssl deflate filter mime >/dev/null; sudo a2ensite -q own >/dev/null
sudo apache2ctl configtest; sudo systemctl restart apache2 || { sudo journalctl -u apache2 -n 20 --no-pager; sudo tail -5 /var/log/apache2/error.log; exit 1; }

n=0; bad=0
get() { curl -sS -m 10 --cacert "$W/cert.pem" --resolve "$D:80:127.0.0.1" --resolve "$D:443:127.0.0.1" --resolve "www.$D:80:127.0.0.1" --resolve "www.$D:443:127.0.0.1" "$@"; }
head_of() { get -o /dev/null -D - "$@" | tr -d '\r'; }
want() { # name, what must be found, text
  if grep -qiE -- "$2" <<<"$3"; then n=$((n+1)); echo "ok   $1"; else bad=$((bad+1)); echo "FAIL $1"; echo "     wanted: $2"; head -20 <<<"$3" | sed 's/^/     /'; fi; }

want "http leads to https, the rest of the address stays" "^location: https://$D/app/\?demo$" "$(head_of "http://$D/app/?demo")"
want "www leads to the address without it"  "^location: https://$D/app/$" "$(head_of "https://www.$D/app/")"
want "the certificate's own check finds its file without encryption" "^proof$" "$(get "http://$D/.well-known/acme-challenge/ok")"
want "and isn't redirected if there is none" "^HTTP/1.1 404" "$(head_of "http://$D/.well-known/acme-challenge/x")"
h=$(head_of "https://$D/")
want "the website opens" "^HTTP/[0-9.]+ 200" "$h"
want "encrypted connections only" "^strict-transport-security: max-age=31536000$" "$h"
want "no other website may show it inside itself" "^x-frame-options: SAMEORIGIN$" "$h"
want "the same rule in its newer form" "^content-security-policy: frame-ancestors 'self'$" "$h"
want "file types aren't guessed" "^x-content-type-options: nosniff$" "$h"
want "camera, microphone and location are off" "^permissions-policy: .*microphone=\(\)" "$h"
want "pages are checked for a newer version" "^cache-control: no-cache$" "$h"
want "umlauts arrive as they should (UTF-8)" "^content-type: text/html; ?charset=utf-8$" "$h"
want "the app opens" 'id="signInForm"' "$(get "https://$D/app/")"
want "the offline part is checked for a newer version" "^cache-control: no-cache$" "$(head_of "https://$D/app/sw.js")"
want "fonts are kept" "^cache-control: public, max-age=2592000$" "$(head_of "https://$D/app/vendor/fonts/atkinson-next-latin.woff2")"
want "the app's description has its type" "^content-type: application/manifest\+json" "$(head_of "https://$D/app/manifest.webmanifest")"
want "scripts have their type" "^content-type: text/javascript" "$(head_of "https://$D/app/app.js")"
want "scripts are sent compressed" "^content-encoding: gzip$" "$(head_of -H "accept-encoding: gzip" "https://$D/app/app.js")"
since=$(head_of "https://$D/app/app.js" | sed -n 's/^[Ll]ast-[Mm]odified: //p')
want "an unchanged file isn't sent again" "^HTTP/[0-9.]+ 304" "$(head_of -H "accept-encoding: gzip" -H "if-modified-since: $since" "https://$D/app/app.js")"
want "a wrong address gives the page for it" "Diese Seite gibt es nicht" "$(get "https://$D/some/where")"
want "and says so to search engines" "^HTTP/[0-9.]+ 404" "$(head_of "https://$D/some/where")"
want "hidden files stay hidden" "^HTTP/[0-9.]+ 403" "$(head_of "https://$D/.env")"
want "the server's rules stay hidden" "^HTTP/[0-9.]+ 403" "$(head_of "https://$D/.htaccess")"
want "the address for security problems is there" "^Contact: https://" "$(get "https://$D/.well-known/security.txt")"
echo "$n checks on a real web server passed, $bad failed."; [ "$bad" = 0 ]
