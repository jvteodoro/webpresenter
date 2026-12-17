#!/bin/sh
# Creates, or brings up to date, the Keycloak client the server manages the team with
# (webpresenter-team: a service account allowed to view and manage the realm's users only).
# New realms get it from the realm import; run this once on a realm imported before it existed.
#
#   deploy/keycloak/team-client.sh <keycloak container> <Keycloak address inside it> <secret>
#
#   production: deploy/keycloak/team-client.sh webpresenter-prod-keycloak-1 http://localhost:8080/auth "$KEYCLOAK_TEAM_SECRET"
#   development: deploy/keycloak/team-client.sh webpresenter-keycloak-1 http://localhost:8180 webpresenter-team-dev-secret
#
# Signs in with the container's own bootstrap administrator (its environment), so no password
# passes through this shell. The secret goes in as an environment variable, not an argument.
set -eu
container=$1
server=$2
TEAM_SECRET=$3
export TEAM_SECRET

docker exec -i -e TEAM_SECRET -e KC_SERVER="$server" "$container" bash -s <<'EOF'
set -eu
kc() { /opt/keycloak/bin/kcadm.sh "$@" --config /tmp/team-client-kcadm.config; }
kc config credentials --server "$KC_SERVER" --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null
id=$(kc get clients -r webpresenter -q clientId=webpresenter-team --fields id --format csv --noquotes)
if [ -z "$id" ]; then
  kc create clients -r webpresenter -s clientId=webpresenter-team \
    -s 'name=webpresenter server (team management)' -s enabled=true -s publicClient=false \
    -s serviceAccountsEnabled=true -s standardFlowEnabled=false -s directAccessGrantsEnabled=false \
    -s "secret=$TEAM_SECRET" >/dev/null
  echo "client webpresenter-team created"
else
  kc update "clients/$id" -r webpresenter -s "secret=$TEAM_SECRET" -s serviceAccountsEnabled=true
  echo "client webpresenter-team updated"
fi
kc add-roles -r webpresenter --uusername service-account-webpresenter-team --cclientid realm-management \
  --rolename view-users --rolename query-users --rolename manage-users --rolename view-realm
echo "service account: view-users, query-users, manage-users, view-realm"
rm -f /tmp/team-client-kcadm.config
EOF
