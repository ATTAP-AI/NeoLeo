#!/bin/bash
# Rebuild js/ai/autonomous-core.js from the Autonomous Mode prompt code (core.ts + catalog.ts).
# Run after changing core.ts or regenerating catalog.ts, then bump autonomous-core.js's ?v= in index.html.
set -e
cd "$(dirname "$0")/../.."
npx --yes esbuild@0.24.0 supabase/functions/neoleo-autonomous/core.ts --bundle --format=iife --global-name=NeoLeoAutoCore \
  --target=es2019 --log-level=warning \
  --banner:js="$(head -3 js/ai/autonomous-core.js)" --outfile=js/ai/autonomous-core.js.new
mv js/ai/autonomous-core.js.new js/ai/autonomous-core.js
