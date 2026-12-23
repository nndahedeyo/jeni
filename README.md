# jeni（試験運用）

すべてをカードで表し、カードを持つ・投げ銭する・受け取ることで、お金に結びつかない jeni（貝）がめぐる仕組みの試験運用です。

- 開く：https://nndahedeyo.github.io/jeni/ （身内での試験運用。招待のリンクから参加します）
- 運営のサーバーはありません。出来事は各自の鍵で署名して、だれでも立てられる複数の中継（Nostr のリレー）に置き、各自の端末にも写しを持ちます
- 2人だけの会話・通話のつなぎ・仲間の輪の中身は、鍵で封をしてから置きます（中継からは読めません）
- 写真・音・動画は、各自の端末の中で軽くしてから、Nostr 用の無料の置き場（Blossom：blossom.nostr.build と blossom.primal.net の2か所）に、各自の鍵で署名した許可で置きます。動画・音は2時間まで（音は AAC 192kbps）。仲間の輪のカードのものは、ファイルごとの鍵で封をしてから置き、鍵は輪の人だけが読める中身に入れます。1ファイル20MBの上限に合わせて長いものは時間で分けて置き、再生では続けて1本として流します。置いたものはだれでも見られます
- ホーム画面に置くと、アプリのように開けます（`manifest.webmanifest`・`sw.js`）。つながらない場所でも開いて使え、出したものは端末に控えて、つながったら中継に届けます
- 毎日1回、すべての出来事の番号を OpenTimestamps でビットコインに刻みます（`stamps/`・`.github/workflows/stamp.yml`）
- 同じ人のアカウントが2つできてしまったら、ひとつにまとめられます（きまりの版6）。残す側が出すまとめる QR（一度きり・7日間）を、もう一方で読んで長押し。片方の鍵をなくしたら、その人を招待した人が認めてから7日後に（そのあいだに前の鍵が使われたら取り消し）。参加の jeni は1回分だけ残り、間違いで使った招待の枠は戻ります
- jeni は円や暗号資産と交換できません。カードの裏の「ウォレット」は開発中です（開発者を募集しています）

## 中身

| ファイル | 役目 |
|---|---|
| `app/rules.js` | jeni のきまり（だれが計算しても同じ結果になる） |
| `app/test.tpl.html` | 画面（見本の版とつなぐ版で同じもの） |
| `app/live.js` | つなぐ版の土台：鍵・中継への読み書き・封 |
| `app/media.js` | 写真・音・動画の下ごしらえ（変換は [Mediabunny](https://mediabunny.dev/) 1.65.2・MPL-2.0 を、使うときだけ jsDelivr から読み込む）と置き場（Blossom）への送り |
| `app/sig.js` `app/seal.js` | 署名（BIP340）と封（AES-GCM・ECDH）。外の部品を使わずに書いている |
| `index.html` | つなぐ版（`python3 tools/build_live.py` で組み立てる） |
| `app/test.html` | 見本の版（どこにもつながない。`python3 tools/build_test.py`） |

## 確かめ

```
node --test tests/rules.test.js tests/seal.test.js && node tests/sig.test.js
python3 tools/build_test.py && MB_DIST=… node tests/test.e2e.js   # MB_DIST：Mediabunny を tsc で組み立てた dist（なければ変換の確かめはとばす）
python3 tools/build_live.py && GENESIS=… MB_DIST=… node tests/live.e2e.js   # 中継と置き場のまねで確かめる（本物には送らない）
node tests/offline.e2e.js   # つながらない場所で開ける・控えて、つながったら届く
BGIMG=… node tests/deliver.e2e.js   # 出したときに止まっていた中継にも、あとで届く（プロフィールの背景が相手にも出る）。BGIMG：細かい写真（ほかの中継には大きすぎるもの）
```

元の構想と最初の試作（Asset-card の app30）は参考にするだけで、ここで一から簡素に作り直しています。
