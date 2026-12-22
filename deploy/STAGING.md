# Staging at staging.msritlibrary.org

A private preview of the new library site. Every page asks for an access code first. The same install later becomes the real site by removing the code.

## Before you start
- A new Ubuntu 24.04 VM (see SETUP_ON_PROXMOX.md): 2 vCPU, 4 GB RAM, 100 GB disk, Docker and the compose plugin installed.
- DNS: an A record `staging.msritlibrary.org` pointing at the public IP that forwards ports 80 and 443 to the VM.
- The VM can reach out to: api.groq.com, access.vtuconsortium.com, your SMTP server, database.clamav.net, Docker Hub.

## 1. Get the code
    git clone https://github.com/harshitagrawal2O/msrit-library-portal.git msrit-library-portal
    cd msrit-library-portal

## 2. First install over plain http (to check it works)
    sudo MODE=http PUBLIC_HOST=staging.msritlibrary.org \
         ADMIN_EMAIL=<chief librarian email> ADMIN_NAME="Chief Librarian" \
         SITE_ACCESS_CODE='<letters, numbers and dashes only; share it only with testers>' \
         ./deploy/install.sh

The installer builds the containers, creates the tables, loads the public site (about 75 pages, the old PDFs, departments) with no demo accounts, and prints a first-login link for the super admin. Wait 2 to 5 minutes after it finishes so ClamAV can load its virus database before testing uploads.

## 3. Switch to https
    sudo apt install certbot
    sudo certbot certonly --standalone -d staging.msritlibrary.org      # stop anything on port 80 first
    mkdir -p deploy/tls
    sudo cp /etc/letsencrypt/live/staging.msritlibrary.org/fullchain.pem /etc/letsencrypt/live/staging.msritlibrary.org/privkey.pem deploy/tls/
    sudo MODE=https PUBLIC_HOST=staging.msritlibrary.org ADMIN_EMAIL=<same> ADMIN_NAME="Chief Librarian" SITE_ACCESS_CODE='<same code>' ./deploy/install.sh

(If the college issues its own certificate, copy that fullchain.pem and privkey.pem instead. Renewal: run certbot renew and copy the files again, then `docker compose -f deploy/docker-compose.yml --env-file deploy/.env restart nginx`.)

## 4. After the first login
1. Open https://staging.msritlibrary.org, enter the access code, then sign in as the super admin (the link the installer printed).
2. Dashboard > Sathne: paste the Groq key (Test key, then save). It is stored encrypted in the database and rotated weekly from the same page.
3. Add the real librarian, HOD and staff accounts (Dashboard > Accounts). Nobody has a demo password on this server.
4. Optional email: add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM to the install command or to deploy/.env, then run the install command again.

## Changing or removing the access code
Edit `SITE_ACCESS_CODE` in `deploy/.env` (empty means no gate), then:

    docker compose -f deploy/docker-compose.yml --env-file deploy/.env up -d app

Changing the code signs every visitor out. `/api/health` stays open for monitoring.

## Updating
    git pull
    sudo MODE=https PUBLIC_HOST=staging.msritlibrary.org ADMIN_EMAIL=<same> ADMIN_NAME="Chief Librarian" ./deploy/install.sh

Secrets in `deploy/.env` are kept. The seed only adds missing content and never overwrites pages the librarian has edited.

## What lives where
- Database: Docker volume `dbdata`. Uploaded files: `FILES_DIR` (default `./files`). Back up both (deploy/backup.sh, docs/RESTORE.md).
- Secrets: only in `deploy/.env` on the server. The repository holds none.
