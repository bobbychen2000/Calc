#!/bin/bash
# small.sh MASTER OUT MB [from to] : two-pass H.264 of MASTER below MB megabytes, picture size kept
set -e; M=$1; O=$2; MB=$3; D=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$M"); CUT=(); [ -n "$4" ] && { CUT=(-ss "$4" -to "$5"); D=$(echo "$5-$4" | bc -l); }
V=$(echo "($MB*1000000*8*0.985/$D-164000)/1000" | bc); L=$O.pass; X="aq-mode=3:aq-strength=0.8:deblock=0,0"
nice -n 5 ffmpeg -v error -y "${CUT[@]}" -i "$M" -an -c:v libx264 -preset slower -profile:v high -pix_fmt yuv420p -b:v ${V}k -maxrate 9000k -bufsize 18000k -x264-params "$X" -pass 1 -passlogfile "$L" -f null -
nice -n 5 ffmpeg -v error -y "${CUT[@]}" -i "$M" -c:v libx264 -preset slower -profile:v high -pix_fmt yuv420p -b:v ${V}k -maxrate 9000k -bufsize 18000k -x264-params "$X" -pass 2 -passlogfile "$L" -colorspace bt709 -color_primaries bt709 -color_trc bt709 -c:a aac -b:a 160k -movflags +faststart -map_metadata -1 "$O"
rm -f "$L"*; ls -la "$O"
