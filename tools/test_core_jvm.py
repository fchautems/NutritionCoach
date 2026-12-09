#!/usr/bin/env python3
"""Run offline core JVM tests without an Android SDK; NOT an APK/device test.

SharedPreferences is simulated by each test. Intent and AtomicFile signatures
throw if executed: this runner cannot validate pickers or Android filesystem IO.
Only public pinned Maven dependencies are downloaded on first run.
"""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile
import urllib.request

DEPS = {'junit.jar': ('junit/junit/4.13.2/junit-4.13.2.jar', '8e495b634469d64fb8acfa3495a065cbacc8a0fff55ce1e31007be4c16dc57d3'), 'hamcrest.jar': ('org/hamcrest/hamcrest-core/1.3/hamcrest-core-1.3.jar', '66fdef91e9739348df7a096aa384a5685f4e875584cce89386a7a47251c4d8e9'), 'json.jar': ('org/json/json/20240303/json-20240303.jar', '3cf6cd6892e32e2b4c1c39e0f52f5248a2f5b37646fdfbb79a66b46b618414ed'), 'android.jar': ('com/google/android/android/4.1.1.4/android-4.1.1.4.jar', '84072541cbb711eff89f7277100ff854929a446dba7ceb1b195c340e0b4fd3cb'), 'ecj.jar': ('org/eclipse/jdt/ecj/3.36.0/ecj-3.36.0.jar', 'a9a969911a55ffd7ad04d3ca4caf4f363b7b80a27701289dba3cc713084080c0')}
STUBS = {'android/util/AtomicFile.java': 'package android.util;\nimport java.io.*;\n/** Compile-only signature. No Android filesystem operation is simulated. */\npublic class AtomicFile {\n public AtomicFile(File f) { throw new UnsupportedOperationException("Android filesystem not tested"); }\n public void delete() { throw new UnsupportedOperationException(); }\n public FileInputStream openRead() throws IOException { throw new UnsupportedOperationException(); }\n public FileOutputStream startWrite() throws IOException { throw new UnsupportedOperationException(); }\n public void finishWrite(FileOutputStream f) { throw new UnsupportedOperationException(); }\n public void failWrite(FileOutputStream f) { throw new UnsupportedOperationException(); }\n}', 'android/content/Intent.java': 'package android.content;\n/** Compile-only signature. Document picker is not tested on the JVM. */\npublic class Intent {\n public static final String ACTION_CREATE_DOCUMENT="create", ACTION_OPEN_DOCUMENT="open", CATEGORY_OPENABLE="openable", EXTRA_TITLE="title", EXTRA_MIME_TYPES="types";\n public Intent(String s) { throw new UnsupportedOperationException("Android intents not tested"); }\n public Intent addCategory(String s){ throw new UnsupportedOperationException(); }\n public Intent setType(String s){ throw new UnsupportedOperationException(); }\n public Intent putExtra(String k,String s){ throw new UnsupportedOperationException(); }\n public Intent putExtra(String k,String[] s){ throw new UnsupportedOperationException(); }\n}'}

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--cache', type=Path, default=Path(tempfile.gettempdir()) / 'nutritioncoach-jvm')
args = parser.parse_args()
cache = args.cache.resolve()
(cache / 'lib').mkdir(parents=True, exist_ok=True)
for name, (remote, checksum) in DEPS.items():
    target = cache / 'lib' / name
    if not target.exists():
        with urllib.request.urlopen('https://repo.maven.apache.org/maven2/' + remote, timeout=30) as response:
            content = response.read()
        if hashlib.sha256(content).hexdigest() != checksum:
            raise ValueError('Dependency integrity check failed: ' + name)
        target.write_bytes(content)
    if hashlib.sha256(target.read_bytes()).hexdigest() != checksum:
        raise ValueError('Cached dependency integrity check failed: ' + name)
with tempfile.TemporaryDirectory(prefix='nc-jvm-') as temporary:
    work = Path(temporary)
    sources = []
    for relative, content in STUBS.items():
        target = work / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding='utf-8')
        sources.append(str(target))
    core = ['CalorieMath','FoodEntry','JournalStore','MealNutrition','PersonalCatalogue',
            'PhotoMealStore','ProfileBackup','FullBackup','UiSignature','UiChannel','MealAnalysis']
    tests = ['CalorieMathTest','JournalStoreTest','MealAnalysisTest','UiSignatureTest',
             'UiChannelTest','ProfileBackupTest','FullBackupTest']
    sources += [str(ROOT / 'app/src/main/java/ch/nutritioncoach' / (x + '.java')) for x in core]
    sources += [str(ROOT / 'app/src/test/java/ch/nutritioncoach' / (x + '.java')) for x in tests]
    jars = [str(cache / 'lib' / name) for name in DEPS if name != 'ecj.jar']
    classes = work / 'classes'
    subprocess.run(['java','-jar',str(cache / 'lib/ecj.jar'),'-17','-nowarn','-cp',
                    os.pathsep.join(jars),'-d',str(classes)] + sources, check=True)
    print('Core JVM tests; simulated preferences; Android Intent/AtomicFile must not execute.', flush=True)
    subprocess.run(['java','-cp',os.pathsep.join([str(classes)] + jars),
                    'org.junit.runner.JUnitCore'] + ['ch.nutritioncoach.' + x for x in tests], check=True)
