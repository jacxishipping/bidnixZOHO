---
name: run-mobile
description: 'Start the Expo React Native app for mobile development.'
argument-hint: 'No arguments needed'
---

# Run Mobile

## When to Use

- Starting a mobile debugging or coding session.
- To start the Expo development server for the `mobile` folder.

## Procedure

1. Open a terminal and navigate to the `mobile` directory (`cd mobile`).
2. Run the `npx expo start` or `npm start` command (varies based on the actual script in `mobile/package.json`).
   - _Note_: Ensure the backend services are running on the local machine concurrently so the mobile frontend can establish network connections.
3. Use the Expo Go app or a simulator to scan the QR code and load the app.

## Post-Run Checks

- Verify the Expo development server starts successfully and provides the connection endpoints.
- Ensure the app loads without major bundling errors.
