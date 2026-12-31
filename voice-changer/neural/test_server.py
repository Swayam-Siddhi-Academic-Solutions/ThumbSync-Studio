"""Integration smoke test with a deliberately fake Seed-VC CLI.
This verifies transport/audio preparation, NOT neural inference or voice realism.
"""
import io, json, os, re, shutil, subprocess, sys, tempfile, time, unittest, urllib.request, urllib.error, wave
from pathlib import Path

HERE=Path(__file__).resolve().parent
PORT=18766
BASE=f"http://127.0.0.1:{PORT}"

def audio(seconds):
    out=io.BytesIO()
    with wave.open(out,"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(22050);w.writeframes(b"\x00\x00"*int(22050*seconds))
    return out.getvalue()

def call(path, token=None, data=None, content_type=None, origin=None):
    headers={}
    if token: headers["X-ThumbSync-Token"]=token
    if content_type: headers["Content-Type"]=content_type
    if data is not None: headers["Origin"]=origin or BASE
    with urllib.request.urlopen(urllib.request.Request(BASE+path,data=data,headers=headers),timeout=10) as r:
        return r.status,r.read()

def multi(fields):
    bound="ThumbSyncTestBoundary123"
    body=b""
    for name, value in fields.items():
        body+=f"--{bound}\r\nContent-Disposition: form-data; name=\"{name}\"".encode()
        if name in ("source","reference"): body+=b'; filename="test.wav"\r\nContent-Type: audio/wav'
        body+=b"\r\n\r\n"+value+b"\r\n"
    body+=f"--{bound}--\r\n".encode()
    return body,f"multipart/form-data; boundary={bound}"

@unittest.skipUnless(shutil.which("ffmpeg") and shutil.which("ffprobe"),"ffmpeg/ffprobe needed")
class CompanionTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.temp=tempfile.TemporaryDirectory()
        root=Path(cls.temp.name)
        (root/"inference.py").write_text("""
import argparse, shutil, time
from pathlib import Path
p=argparse.ArgumentParser()
for k in ('source','target','output','diffusion-steps','length-adjust','inference-cfg-rate','f0-condition','auto-f0-adjust','semi-tone-shift','fp16'):p.add_argument('--'+k,required=True)
a=p.parse_args()
assert a.f0_condition=='False' and a.auto_f0_adjust=='False' and a.length_adjust=='1.0'
assert a.diffusion_steps in ('25','40')
if a.diffusion_steps=='40':time.sleep(10)
shutil.copyfile(a.source,Path(a.output)/'test.wav')
""")
        cls.proc=subprocess.Popen([sys.executable,str(HERE/"server.py"),"--seed-dir",str(root),"--python",sys.executable,"--port",str(PORT),"--no-browser"],stdout=subprocess.PIPE,stderr=subprocess.PIPE)
        for _ in range(50):
            try:
                _,html=call("/")
                cls.token=re.search(rb"token='([^']+)'",html).group(1).decode()
                break
            except (OSError,AttributeError):time.sleep(.1)
        else:raise RuntimeError("Local test server failed to start")
    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate();cls.proc.communicate(timeout=10);cls.temp.cleanup()
    def submit(self, mode="preview",quality="balanced",reference=5,source=20):
        data,ct=multi({"source":audio(source),"reference":audio(reference),"mode":mode.encode(),"quality":quality.encode(),"consent":b"yes"})
        code,r=call("/api/convert",self.token,data,ct)
        self.assertEqual(code,202)
        return json.loads(r)["id"]
    def wait(self,jid,terminal=("done","error","cancelled")):
        for _ in range(100):
            _,r=call("/api/jobs/"+jid,self.token)
            state=json.loads(r)
            if state["status"] in terminal:return state
            time.sleep(.1)
        self.fail("Conversion did not reach expected state: "+str(state))
    def test_all(self):
        with self.assertRaises(urllib.error.HTTPError) as e:call("/api/health")
        self.assertEqual(e.exception.code,403)
        _,r=call("/api/health",self.token);self.assertTrue(json.loads(r)["ready"])
        data,ct=multi({"source":audio(2),"reference":audio(5),"consent":b"yes"})
        with self.assertRaises(urllib.error.HTTPError) as e:call("/api/convert",self.token,data,ct,origin="https://example.org")
        self.assertEqual(e.exception.code,403)
        jid=self.submit();s=self.wait(jid);self.assertEqual(s["status"],"done",s)
        _,r=call("/api/jobs/"+jid+"/audio",self.token)
        with wave.open(io.BytesIO(r)) as w:self.assertAlmostEqual(w.getnframes()/w.getframerate(),15,places=2)
        jid=self.submit(mode="full");s=self.wait(jid);self.assertEqual(s["status"],"done",s);self.assertAlmostEqual(s["seconds"],20)
        jid=self.submit(reference=2);s=self.wait(jid);self.assertEqual(s["status"],"error",s)
        jid=self.submit(quality="studio");self.wait(jid,terminal=("model","error"));call("/api/jobs/"+jid+"/cancel",self.token,b"");s=self.wait(jid);self.assertEqual(s["status"],"cancelled",s)
if __name__=="__main__":unittest.main()
