"""Regression for a real Unix anonymous pipe (not Node spawn's socketpair)."""
import os
from pathlib import Path
import select
import subprocess
import time
import unittest

MODULE = Path(__file__).with_name('readiness-output.mjs').resolve().as_uri()


class ReadinessOutputTests(unittest.TestCase):
    def test_exact_eof_while_host_is_alive(self):
        script = f"""
            import {{ writeReadyAndClose }} from {MODULE!r};
            const frame = Buffer.alloc(172, 42);
            frame.write('GRR1');
            writeReadyAndClose(frame);
            process.stdin.resume();
        """
        with subprocess.Popen(['node', '--input-type=module', '-e', script],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                              stderr=subprocess.DEVNULL) as child:
            try:
                received = bytearray()
                deadline = time.monotonic() + 5
                while True:
                    remaining = deadline - time.monotonic()
                    self.assertGreater(remaining, 0, 'Missing private pipe EOF')
                    self.assertTrue(select.select([child.stdout], [], [], remaining)[0],
                                    'Missing private pipe EOF')
                    chunk = os.read(child.stdout.fileno(), 173 - len(received))
                    if not chunk:
                        break
                    received.extend(chunk)
                    self.assertLessEqual(len(received), 172, 'Trailing response bytes')
                self.assertTrue(received == b'GRR1' + b'*' * 168, 'Wrong response')
                self.assertIsNone(child.poll(), 'Host exited before EOF verification')
                child.stdin.close()
                self.assertEqual(child.wait(timeout=5), 0)
            finally:
                if child.poll() is None:
                    child.kill()
                    child.wait(timeout=5)


if __name__ == '__main__':
    unittest.main()
