#!/bin/bash
# register TOKEN [NAME]   ties this box to the repository, once (README.md says where GitHub shows the token)
# remove TOKEN            takes it off again
# without a word          waits for jobs
cd /home/runner || exit 1
case "$1" in
  register)
    [ -n "$2" ] || { echo "The token is missing: docker compose run --rm runner register TOKEN"; exit 2; }
    if [ -f .runner ]; then ./config.sh remove --local || exit 1; fi   # registered before: forget that first
    exec ./config.sh --unattended --replace --url "https://github.com/$REPOSITORY" --token "$2" --name "${3:-$LABEL}" --labels "$LABEL" ;;
  remove)
    [ -n "$2" ] || { echo "The token is missing: docker compose run --rm runner remove TOKEN"; exit 2; }
    exec ./config.sh remove --token "$2" ;;
  '')
    [ -f .runner ] || { echo "Not registered yet. First: docker compose run --rm runner register TOKEN"; exit 1; }
    exec ./run.sh ;;
  *) exec "$@" ;;
esac
