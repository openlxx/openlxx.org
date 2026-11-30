#!/usr/bin/env bash
# One-time setup of a fresh Debian or Ubuntu server for openlxx.org.
#
# Run as root, once, with the PUBLIC half of the deploy key (the private half
# goes in the repository's SSH_PRIVATE_KEY secret):
#
#   curl -fsSL https://raw.githubusercontent.com/openlxx/openlxx.org/main/etc/bootstrap.sh \
#     | sudo bash -s -- 'ssh-ed25519 AAAA... openlxx-deploy'
#
# It installs what `make deploy` needs (git, make, a C toolchain for the
# sqlite3 binding, nginx, certbot, curl), creates the deploy user with
# passwordless sudo and the key, installs nvm for that user, opens the
# firewall for SSH and web traffic if ufw is present, and clones the
# repository. The first deploy (CD, or `make deploy` on the server) installs
# Node, builds, configures nginx and systemd, and gets the TLS certificate once
# DNS points here. Safe to run again: every step checks before it acts.

set -euo pipefail

DEPLOY_KEY="${1:-}"
DEPLOY_USER="${DEPLOY_USER:-deploy}"
DEPLOY_DIR="${DEPLOY_DIR:-/srv/openlxx}"
REPO_URL="${REPO_URL:-https://github.com/openlxx/openlxx.org.git}"
NVM_VERSION="${NVM_VERSION:-v0.40.3}"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this as root (sudo bash etc/bootstrap.sh 'ssh-ed25519 ...')." >&2
  exit 1
fi
if ! command -v apt-get >/dev/null 2>&1; then
  echo "This script expects Debian or Ubuntu (apt-get)." >&2
  exit 1
fi

echo "== packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q git make build-essential python3 nginx certbot curl ca-certificates

echo "== deploy user: $DEPLOY_USER"
if ! id -u "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd --create-home --shell /bin/bash "$DEPLOY_USER"
fi
sudoers="/etc/sudoers.d/90-$DEPLOY_USER"
echo "$DEPLOY_USER ALL=(ALL) NOPASSWD:ALL" > "$sudoers.tmp"
chmod 0440 "$sudoers.tmp"
visudo -cf "$sudoers.tmp" >/dev/null
mv -f "$sudoers.tmp" "$sudoers"

home="$(getent passwd "$DEPLOY_USER" | cut -d: -f6)"
install -d -m 0700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$home/.ssh"
keys="$home/.ssh/authorized_keys"
touch "$keys"
chown "$DEPLOY_USER:$DEPLOY_USER" "$keys"
chmod 0600 "$keys"
if [ -n "$DEPLOY_KEY" ]; then
  if ! grep -qxF "$DEPLOY_KEY" "$keys"; then
    echo "$DEPLOY_KEY" >> "$keys"
    echo "added the deploy key"
  fi
else
  echo "note: no deploy key given; add one to $keys before CD can connect"
fi

echo "== nvm $NVM_VERSION for $DEPLOY_USER"
if [ ! -s "$home/.nvm/nvm.sh" ]; then
  sudo -u "$DEPLOY_USER" -H bash -c \
    "curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/$NVM_VERSION/install.sh | PROFILE=/dev/null bash"
fi

echo "== firewall"
if command -v ufw >/dev/null 2>&1; then
  ufw allow OpenSSH >/dev/null
  ufw allow 'Nginx Full' >/dev/null
  echo "ufw allows SSH, HTTP and HTTPS"
else
  echo "no ufw; make sure ports 22, 80 and 443 are open in the provider's firewall"
fi

echo "== repository: $DEPLOY_DIR"
install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$DEPLOY_DIR"
if [ ! -d "$DEPLOY_DIR/.git" ]; then
  sudo -u "$DEPLOY_USER" -H git clone --branch main "$REPO_URL" "$DEPLOY_DIR"
fi

cat <<EOF

Done. Next:
  1. Point DNS at this server: A (and AAAA, if it has IPv6) records for
     openlxx.org, www.openlxx.org, openseptuagint.org and www.openseptuagint.org.
  2. Add the deploy key's private half as the repository secret SSH_PRIVATE_KEY
     (optionally SSH_KNOWN_HOSTS from: ssh-keyscan -H openlxx.org).
  3. Push to main, or run the Continuous Deployment workflow by hand. The
     certificate is issued by the first deploy after DNS reaches this server;
     until then the site is served over plain HTTP.
EOF
