# Put the portal on the library server (separate VM)

Do not install it on the CRIS (DSpace) VM or the Koha machine. Make a new VM on the Proxmox host.

## 1. Create the VM (Proxmox web page, about 10 minutes)
1. Upload an Ubuntu Server 24.04 ISO (Datacenter > local > ISO Images), or use an existing template.
2. Create VM: 2 cores, 4 GB memory, 100 GB disk (more if many submissions are expected), network on the same bridge as the CRIS VM (vmbr0).
3. Install Ubuntu. Tick "Install OpenSSH server". Give the VM a fixed IP from the college range (ask the network team), note its gateway and DNS.
4. Ask the network team to publish it: a public IP or a forward of ports 80 and 443 to this VM. For a first trial, port 80 alone is enough.

## 2. Install the portal (on the VM)
Copy the portal folder (the zip) to the VM, unzip it, then:

    cd msrit-library-portal
    sudo MODE=http PUBLIC_HOST=<public IP or name> ADMIN_EMAIL=<chief librarian email> ADMIN_NAME="Chief Librarian" ./deploy/install.sh

The last lines print the first-login link or password for the super admin. Add SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS and SMTP_FROM to the command to turn on emails.

## 3. Later
- Domain plus certificate: put fullchain.pem and privkey.pem in deploy/tls and run again with MODE=https PUBLIC_HOST=library.<domain>.
- Backups: see docs/RESTORE.md and deploy/backup.sh.
- Update: copy the new folder over, run the same install command again (secrets are kept).
