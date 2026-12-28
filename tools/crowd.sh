#!/bin/bash
# Cuts the crowd and the whistle out of the recordings listed in public/sounds/CREDITS.md.
# bash tools/crowd.sh <folder with the recordings, named by their Freesound number>
set -e
from=$1
to=$(dirname "$0")/../public/sounds

# name, recording, start, seconds, fade in, fade out, loudness (LUFS), extra filters
cut() {
  ffmpeg -v error -y -ss "$3" -t "$4" -i "$from/$2.mp3" \
    -af "aformat=channel_layouts=stereo,highpass=f=70${8:+,$8},afade=t=in:d=$5,afade=t=out:st=$(echo "$4-$6" | bc):d=$6,loudnorm=I=$7:TP=-1.5:LRA=20,aresample=44100" \
    -b:a 112k "$to/$1.mp3" < /dev/null
}

# Always there. These repeat, and the game blends the ends together.
cut murmur 424354 1 44 0 0 -22 "extrastereo=m=1.6" &
cut singing-1 612131 5 24 0 0 -20 "lowpass=f=1500" &   # without the whistling
cut singing-2 829456 184.5 36 0 0 -20 &
cut jeer 612131 12 18 0 0 -20 "highpass=f=1500" &      # only the whistling
cut clapping 829456 87.5 11.5 0 0 -18 &

# Moments
cut roar-1 829456 46.2 13 0.03 6 -13 &
cut roar-2 829456 110 13 0.03 6 -13 &
cut goal 189821 23.1 5.4 0.02 2.4 -13 &
cut cheer 829456 12.2 7 0.05 4 -16 &
cut ooh-1 494362 2.9 5.6 0.1 3 -15 &
cut ooh-2 612131 31.1 4 0.08 1.8 -15 &
cut groan 612131 35.8 4 0.15 2 -17 &
wait

# The referee: one short blast, one long one, and three for full time.
W="$from/568995.mp3"
ref() { ffmpeg -v error -y -i "$W" -filter_complex "$2,highpass=f=900,aecho=0.9:0.5:55|110:0.16|0.09,apad=pad_dur=0.25,volume=17dB,alimiter=limit=0.8:level=false[o]" -map "[o]" -ac 1 -ar 44100 -b:a 96k "$to/$1.mp3" < /dev/null; }
ref whistle-short "[0]atrim=9.44:9.98,asetpts=PTS-STARTPTS" &
ref whistle-long "[0]atrim=12.68:13.62,asetpts=PTS-STARTPTS" &
ref whistle-end "[0]atrim=9.44:9.98,asetpts=PTS-STARTPTS[a];[0]atrim=6.70:7.44,asetpts=PTS-STARTPTS[b];[0]atrim=12.68:13.62,asetpts=PTS-STARTPTS[c];[a][b][c]concat=n=3:v=0:a=1" &
wait
