#!/bin/sh
# Everything OSM has within RADIUS metres of a point, with geometry:  overpass.sh out.json LAT LON [RADIUS]
# overpass-api.de answers 406 without a User-Agent; the mail.ru mirror is the fallback.
OUT=$1; LAT=$2; LON=$3; R=${4:-450}
Q="[out:json][timeout:90];(nwr(around:$R,$LAT,$LON););out geom tags;"
for EP in https://overpass-api.de/api/interpreter https://maps.mail.ru/osm/tools/overpass/api/interpreter; do
  curl -s -m 120 -A "srinagar-sim-research/1.0" --data-urlencode "data=$Q" "$EP" -o "$OUT"
  [ "$(wc -c < "$OUT")" -gt 2000 ] && { echo "$OUT: $(wc -c < "$OUT") bytes from $EP"; exit 0; }
done
echo "Overpass failed:"; head -c 300 "$OUT"; exit 1
