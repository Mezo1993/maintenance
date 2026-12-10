#!/usr/bin/env node
"use strict";
// Prints a fresh VAPID key pair for phone/PC notifications. Run it on YOUR machine and paste the values into
// Netlify environment variables (VAPID_PRIVATE_KEY as a Secret). Never commit or chat the private key.
// Use a DIFFERENT pair for the test site and the production site.
const { generateVapidKeys } = require("../netlify/functions/lib/webpush");
const k = generateVapidKeys();
console.log("VAPID_PUBLIC_KEY=" + k.publicKey);
console.log("VAPID_PRIVATE_KEY=" + k.privateKey);
console.log("VAPID_SUBJECT=mailto:YOUR-EMAIL@example.com   # replace with a real contact address");
