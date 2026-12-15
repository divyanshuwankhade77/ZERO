#!/bin/sh
# Starts Zero on Linux.
here=$(dirname "$(readlink -f "$0")")

if [ "$(id -u)" = "0" ]; then
  echo "Zero doesn't need administrator rights. Start it as your normal user, without sudo." >&2
  exit 1
fi

# The floating mini chat has to place its own window, which Wayland doesn't allow.
# X11 mode works on both kinds of desktop (Wayland desktops provide it through XWayland).
if [ -n "$DISPLAY" ]; then
  exec "$here/zero" --ozone-platform=x11 "$@"
fi
exec "$here/zero" "$@"
