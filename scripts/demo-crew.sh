#!/usr/bin/env bash
# Ready-made call for the crew phone demo.
#   bash scripts/demo-crew.sh setup   once after a reset: the patient (Lakshmi Rao, with a record) and an extra
#                                     ambulance (demo-als-1, driver +91 71000 99999) the simulated city does NOT drive.
#   bash scripts/demo-crew.sh call    right before you show it: sends the ambulance to Lakshmi (critical) and posts a
#                                     chat line. The crew phone must press Accept within 60 s or the call times out
#                                     (run `call` again, it resets everything).
# Needs the service on localhost:8080 and MEDIDISPATCH_DEMO_CODE in .env.
BASE=${BASE:-http://localhost:8080}
OPERATOR=${OPERATOR:-"+91 98450 12345"}
CODE=${CODE:-$(grep -E '^MEDIDISPATCH_DEMO_CODE=' "$(dirname "$0")/../.env" | cut -d= -f2)}

curl -s -X POST "$BASE/api/auth/code" -H 'Content-Type: application/json' -d "{\"phone\":\"$OPERATOR\"}" > /dev/null
TOKEN=$(curl -s -X POST "$BASE/api/auth/token" -H 'Content-Type: application/json' \
  -d "{\"phone\":\"$OPERATOR\",\"code\":\"$CODE\"}" | grep -o '"token":"[^"]*"' | cut -d'"' -f4)
[ -n "$TOKEN" ] || { echo "Could not sign in as the operator"; exit 1; }
call() { curl -s -w ' [%{http_code}]\n' -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' "$@" | cut -c1-160; }

case "$1" in
setup)
  call -X POST "$BASE/api/patients" -d '{"id":"demo-lakshmi","home":{"latitude":12.9500,"longitude":77.5900},"name":"Lakshmi Rao","age":68,"sex":"FEMALE","emergencyContact":{"name":"Arun Rao","phone":"+91 98450 11122"}}'
  call -X PUT "$BASE/api/patients/demo-lakshmi/record" -d '{"bloodGroup":"B+","spo2TargetLowered":false,"allergies":[{"substance":"Penicillin","reaction":"Rash and swelling"}],"conditions":[{"name":"Type 2 diabetes","sinceYear":2012},{"name":"High blood pressure","sinceYear":2015}],"medicines":[{"name":"Metformin","dose":"500 mg","howOften":"Twice a day"},{"name":"Amlodipine","dose":"5 mg","howOften":"Once a day"}],"reports":[]}'
  call -X POST "$BASE/api/units" -d '{"id":"demo-als-1","type":"AMBULANCE_ALS","position":{"latitude":12.9350,"longitude":77.5850},"baseId":"blr-h-jayanagar","driver":{"name":"Ramesh Kumar","phone":"+91 71000 99999"}}'
  echo "Setup done. Crew phone: +91 71000 99999. Now sign in there, then run: bash scripts/demo-crew.sh call"
  ;;
call)
  OLD=$(curl -s -H "Authorization: Bearer $TOKEN" "$BASE/api/patients/demo-lakshmi/case" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
  [ -n "$OLD" ] && call -X POST "$BASE/api/cases/$OLD/cancel" -d '{"unitId":null,"reason":"Demo reset"}'
  call -X POST "$BASE/api/units/demo-als-1/back-in-service"
  call -X PUT "$BASE/api/units/demo-als-1/position" -d '{"latitude":12.9350,"longitude":77.5850}'
  NOW=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
  call -X POST "$BASE/api/readings" -d "{\"patientId\":\"demo-lakshmi\",\"timeStamp\":\"$NOW\",\"heartRate\":138,\"spo2\":86,\"systolicBp\":82,\"diastolicBp\":50,\"respRate\":28,\"temperature\":38.9,\"consciousness\":\"CONFUSED\",\"onOxygen\":false}"
  sleep 2
  CASE=$(curl -s -H "Authorization: Bearer $TOKEN" "$BASE/api/patients/demo-lakshmi/case" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)
  call -X POST "$BASE/api/cases/$CASE/send" -d '{"unitId":"demo-als-1","reason":"Ready-made call for the crew demo"}'
  call -X POST "$BASE/api/cases/$CASE/chat" -d '{"text":"Control room here. Lakshmi is confused and breathing fast. Her son Arun is at home with her."}'
  echo "Call sent to demo-als-1. Press Accept on the crew phone within 60 seconds."
  ;;
*) echo "usage: bash scripts/demo-crew.sh setup|call" ;;
esac
