import json, subprocess
m = json.load(open('/tmp/frames/frames.json')); fr = m['frames']
with open('/tmp/frames/list.txt', 'w') as f:
    for i, x in enumerate(fr):
        nxt = fr[i + 1]['ts'] if i + 1 < len(fr) else max(m['end'], x['ts'] + 0.5)
        f.write("file '%s'\nduration %.4f\n" % (x['file'], max(0.001, nxt - x['ts'])))
    f.write("file '%s'\n" % fr[-1]['file'])
print('frames', len(fr), 'seconds %.1f' % (m['end'] - fr[0]['ts']))
subprocess.check_call(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', '/tmp/frames/list.txt', '-vf', 'fps=30,scale=1600:900:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-movflags', '+faststart', '/tmp/shots/demo.mp4'])
