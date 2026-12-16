# Cocoflow Firebase and local ESP32 dashboard

## Firebase project

This app is configured for project `cocoflow-d6d46`, database `https://cocoflow-d6d46-default-rtdb.europe-west1.firebasedatabase.app`, machine ID `cocoflow-01`. Local browser config lives in ignored `.env.local`; restart the dev server after editing it.

## One-time Firebase setup

1. In Firebase Console → Authentication → Sign-in method, enable **Anonymous** authentication. The web dashboard signs in anonymously; it does not ask for an email or password.
2. Review and publish the authenticated-only rules in `database.rules.json`. Do not switch to public read/write rules. Current dashboard data path is `/machines/cocoflow-01/telemetry`.
3. From this folder, after renewing Firebase CLI credentials with `firebase login --reauth`, deploy with `firebase deploy --only database --project cocoflow-d6d46`.
4. Run `npm run dev`, open the page in Chrome/Edge, connect the ESP32 USB serial port, and watch **Firebase live data → Last write**. First data appears after live serial frames are received.

Anonymous access avoids a sign-in form, but it is not private: any visitor who can load the web app can create an anonymous Firebase identity. Do not expose remote actuator command writes to anonymous users on an internet-facing deployment. Physical motor/pump/door controls in this dashboard are sent directly over its USB serial connection.

## Firmware protocol notes

The dashboard reads both `DATA,key=value,...` frames and the pasted firmware's repeated `Key: Value` status lines. The pasted sketch exposes LOW/HIGH, START/STOP, TARE/TARE_UPPER, LID_CAL, PUMP_ON/OFF, MOTOR_ON/OFF, DOOR_OPEN/CLOSE, and STATUS over serial.

The pasted firmware does not emit temperature data and does not implement a calibration-with-known-weight command; its load-cell calibration factors must already be stored in Preferences by the calibration sketch. The status output has no explicit HX711 readiness/calibration flags, so the dashboard cannot certify calibration based only on its weight values.
