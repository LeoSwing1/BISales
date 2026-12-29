import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Flutter companion declares its dependencies and Android network permission',()=>{
 const pub=read('mobile/pubspec.yaml');
 for(const dependency of ['flutter:','http:','file_picker:','url_launcher:'])assert.ok(pub.includes(dependency));
 assert.match(read('mobile/android/app/src/main/AndroidManifest.xml'),/android.permission.INTERNET/);
 assert.ok(existsSync(new URL('../mobile/lib/main.dart',import.meta.url)));
});
test('Flutter companion uses server APIs and documents unsigned source status',()=>{
 const source=read('mobile/lib/main.dart');
 assert.ok(source.includes('/api$path')&&source.includes("request('/login'"));
 assert.match(read('mobile/README.md'),/uncompiled|source only/i);
});

test('Android release requires external signing and never uses debug keys',()=>{
 const gradle=read('mobile/android/app/build.gradle.kts');
 assert.match(gradle,/Release signing requires/);
 assert.match(gradle,/BI_ANDROID_KEYSTORE_PATH/);
 assert.doesNotMatch(gradle,/signingConfigs.getByName\("debug"\)/);
 const workflow=read('.github/workflows/android-release.yml');
 assert.match(workflow,/workflow_dispatch/);
 assert.match(workflow,/environment: mobile-release/);
 assert.match(workflow,/secrets.BI_ANDROID_KEYSTORE_BASE64/);
});
