# SSL Certificates

Place your SSL certificates here:

- `cert.pem` - SSL certificate
- `key.pem` - Private key

## Generate Self-Signed Certificate (Development)

```bash
openssl req -x509 -nodes -days 365 -newkey rsa:2048 \
  -keyout key.pem -out cert.pem \
  -subj "/CN=localhost/O=Community/C=KR"
```

## Let's Encrypt (Production)

```bash
certbot certonly --webroot -w /var/www/html -d yourdomain.com
```

**Note:** Never commit real certificates to version control.
