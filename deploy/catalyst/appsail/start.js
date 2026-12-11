#!/usr/bin/env node
'use strict';

// AppSail injects the port the instance must listen on; the backend reads PORT.
// Set it before loading the compiled NestJS app so dotenv cannot override it.
if (process.env.X_ZOHO_CATALYST_LISTEN_PORT) {
  process.env.PORT = process.env.X_ZOHO_CATALYST_LISTEN_PORT;
}

require('./dist/src/main.js');
