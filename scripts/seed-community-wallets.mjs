// Local-only paper accounts. No RPC connection or on-chain transactions.
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { mkdirSync, existsSync, writeFileSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import assert from "node:assert/strict";
import bs58 from "bs58";
import sharp from "sharp";
import { publishDemoPosts } from "./community-posts.mjs";

const origin = "http://127.0.0.1:3219";
const dir = homedir() + "/.bunny-pg/community-demo";
const profiles = [
  {
    handle: "linh_macro_demo",
    location: "Hà Nội",
    theme: "Macro Notes",
    bio: "Theo dõi lãi suất và lạm phát. Mình ghi lại cả những lần đổi ý.",
    colors: ["#afe9da", "#134e4a"],
    topic: "Economy",
    question: "Will the next rate decision be a cut of at least 25 bps?",
    side: "YES",
    qty: 50,
    prices: [38, 44, 41],
    first:
      "Mình mua một ít YES ở 38¢. Chỉ cần xác suất hạ lãi suất nhích lên trước cuộc họp là mình sẽ chốt, không định giữ đến ngày công bố.",
    trade:
      "Chốt lệnh đầu ở 44¢ rồi. Lần này mình vào lại với khối lượng nhỏ hơn, vì một lần giảm lạm phát chưa đủ thuyết phục mình.",
    opinion:
      "Nếu hai đội giữ nguyên cách đá sau giờ nghỉ thì mình nghiêng về NO. Chỉ một bàn sớm thôi là mình phải tính lại.",
    reply:
      "Bạn có tính cả thời gian hiệp phụ không? Mình hay kiểm tra kỹ phần này trước khi chọn cửa ít bàn.",
  },
  {
    handle: "bao_90_demo",
    location: "Đà Nẵng",
    theme: "90 Minutes",
    bio: "Bóng đá, bàn thắng và những thay đổi sau giờ nghỉ.",
    colors: ["#ffd0a3", "#7c2d12"],
    topic: "Sports",
    question: "Will both teams score in the second half of the final?",
    side: "NO",
    qty: 72,
    prices: [54, 61, 52],
    first:
      "Mình chọn NO. Kịch bản dễ thua nhất là đội đang dẫn chủ động lùi sâu quá sớm, nhường hẳn tuyến giữa.",
    trade:
      "Vừa cắt lỗ lệnh trước. Ở 39¢ mình thử lại cửa NO với 72 hợp đồng. Muốn cả hai đội cùng ghi bàn sau giờ nghỉ thì nhịp trận phải khác hẳn hiệp một.",
    opinion:
      "Mình đợi ảnh chụp từ máy thật. Video giới thiệu đẹp đến đâu cũng chưa cho thấy pin có đủ dùng cả ngày không.",
    reply: "Nếu chỉ giao cho nhóm đặt trước thì có được tính là mở bán không nhỉ?",
  },
  {
    handle: "mai_chip_demo",
    location: "TP HCM",
    theme: "Product Watch",
    bio: "Phần cứng tiêu dùng. Mốc giao hàng quan trọng hơn ngày ra mắt.",
    colors: ["#d1c5ff", "#442782"],
    topic: "Technology",
    question: "Will the first batch of Nova smart glasses ship before March 31?",
    side: "YES",
    qty: 36,
    prices: [49, 56, 62],
    first:
      "Mình vào YES trước đợt đặt hàng. Điều mình muốn thấy tiếp theo là ngày giao cụ thể trên hóa đơn, chứ không phải thêm một đoạn teaser.",
    trade:
      "Đã chốt một vòng ở 56¢. Mình giữ lại một vị thế nhỏ cho mốc 31/3. Nếu lịch giao đợt đầu lùi sang tháng 4 thì luận điểm này hết giá trị.",
    opinion:
      "Một lần hoãn vì gió vẫn còn cửa phóng dự phòng. Nếu phải đưa tên lửa về nhà chứa để kiểm tra động cơ thì mình mới đổi sang NO.",
    reply: "Mình cũng đang nhìn vào cửa phóng thứ hai. Hai lần thử cách nhau bao lâu vậy?",
  },
  {
    handle: "khoa_orbit_demo",
    location: "Huế",
    theme: "Launch Window",
    bio: "Theo dõi lịch phóng, thời tiết và các mốc thử nghiệm động cơ.",
    colors: ["#a5d8ff", "#173c70"],
    topic: "Science",
    question: "Will the Aurora lunar probe launch during its first two launch windows?",
    side: "NO",
    qty: 48,
    prices: [65, 58, 63],
    first:
      "Mình chọn NO vì lịch thử động cơ và lịch phóng sát nhau. Chỉ cần phải chạy lại một bài kiểm tra là gần như mất cửa đầu.",
    trade:
      "Giá NO lên 42¢ rồi, mình vẫn giữ quan điểm cũ nhưng giảm số lượng. Hai cửa phóng cho đội vận hành nhiều thời gian hơn mình nghĩ.",
    opinion:
      "Mình nghiêng về giữ nguyên lãi suất. Nếu kỳ này chỉ phát tín hiệu sẽ giảm ở kỳ sau thì cửa YES vẫn thua.",
    reply:
      "Mình đồng ý ở điểm không giữ tới ngày công bố. Bạn sẽ đổi ý nếu số liệu việc làm mạnh hơn dự kiến chứ?",
  },
];
mkdirSync(dir, { recursive: true, mode: 0o700 });
async function avatar(p, i) {
  const [bg, fg] = p.colors;
  const mark = [
    '<path d="M18 81L46 55L65 69L103 28M74 28H103V58"/>',
    '<circle cx="64" cy="64" r="45"/><path d="M64 42L85 58L77 82H51L43 58Z M64 42V20M85 58L106 51M77 82L90 100M51 82L38 100M43 58L22 51"/>',
    '<rect x="31" y="31" width="66" height="66" rx="13"/><path d="M52 16V31M76 16V31M52 97V112M76 97V112M16 52H31M16 76H31M97 52H112M97 76H112"/><circle cx="64" cy="64" r="12"/>',
    '<circle cx="64" cy="64" r="30"/><ellipse cx="64" cy="64" rx="57" ry="14" transform="rotate(-30 64 64)"/><circle cx="35" cy="24" r="3"/>',
  ][i];
  const svg =
    '<svg width="128" height="128" xmlns="http://www.w3.org/2000/svg"><rect width="128" height="128" fill="' +
    bg +
    '"/><g stroke="' +
    fg +
    '" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round">' +
    mark +
    "</g></svg>";
  return "data:image/jpeg;base64," + (await sharp(Buffer.from(svg)).jpeg().toBuffer()).toString("base64");
}
const clients = [];
async function login(p) {
  const file = dir + "/" + p.handle + ".pem";
  if (!existsSync(file))
    writeFileSync(file, generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }), {
      mode: 0o600,
      flag: "wx",
    });
  const key = createPrivateKey(readFileSync(file));
  const address = bs58.encode(Buffer.from(createPublicKey(key).export({ format: "jwk" }).x, "base64url"));
  let bearer;
  async function api(action, fields = {}, step = action) {
    const response = await fetch(origin + "/api/social", {
      method: "POST",
      redirect: "error",
      headers: {
        origin,
        "Content-Type": "application/json",
        ...(bearer ? { Authorization: "Bearer " + bearer } : {}),
      },
      body: JSON.stringify({ ...fields, address, action, token: "demo-v1-" + p.handle + "-" + step }),
    });
    const data = await response.json();
    if (!response.ok) throw Error(p.handle + " " + action + " " + data.error);
    return data;
  }
  const { nonce, message } = await api("challenge");
  assert(message.includes(origin) && message.includes(address) && message.includes("Sign in to BunnyWallet"));
  bearer = (await api("verify", { nonce, signature: bs58.encode(sign(null, Buffer.from(message), key)) }))
    .token;
  clients.push(api);
  return { api, address };
}
try {
  if (process.argv.includes("--posts-only")) {
    for (const p of profiles) {
      assert(existsSync(dir + "/" + p.handle + ".pem"));
      const { api, address } = await login(p);
      const state = await api("read");
      assert(state.members.some((m) => m.id === state.viewer && m.handle === p.handle));
      Object.assign(p, {
        api,
        address,
        user: state.viewer,
        market: state.markets.find((m) => m.question === p.question).id,
      });
    }
    await publishDemoPosts(profiles);
  } else {
    for (const [i, p] of profiles.entries()) {
      const { api, address } = await login(p);
      const state = await api("profile", {
        handle: p.handle,
        location: p.location,
        bio: "Demo · " + p.bio,
        website: "",
        avatar: await avatar(p, i),
      });
      if (!state.credited) await api("paperCredit");
      // Older local fixtures subscribed these four demo signers to each other.
      const next = profiles[(i + 1) % profiles.length];
      for (const sub of state.subscriptions.filter((s) => s.mode !== "stopped")) {
        const trader = state.strategies.find((t) => t.id === sub.strategy_id);
        if (
          trader?.title === next.theme &&
          state.members.find((m) => m.id === trader.creator)?.handle === next.handle
        )
          await api("stop", { id: sub.id }, "stop-demo-ring");
      }
      const s = state.isLead
        ? state
        : await api("registerLead", { confirm: true, title: p.theme, body: "Demo · " + p.bio });
      const m = await api("market", { title: "[Test] " + p.question, topic: p.topic, price: p.prices[0] });
      Object.assign(p, {
        api,
        address,
        user: s.viewer,
        strategy: s.strategies.find((t) => t.creator === s.viewer).id,
        market: m.markets.find((t) => t.question === p.question).id,
      });
    }
    for (const [i, p] of profiles.entries()) {
      const next = profiles[(i + 1) % profiles.length];
      await p.api("follow", { id: next.user });
    }
    const cost = (p, yes) => (p.side === "YES" ? yes : 100 - yes);
    async function trade(p, round) {
      const state = await p.api(
        "post",
        {
          strategy: p.strategy,
          id: p.market,
          price: cost(p, p.prices[round]),
          qty: round ? p.qty : 80,
          body: round ? p.trade : p.first,
          side: p.side,
        },
        "entry" + round,
      );
      const post = state.posts.find((t) => t.author === p.user && t.body === (round ? p.trade : p.first));
      const lot = state.lots.find((l) => l.post === post.id && !l.subscription);
      await p.api("quote", { id: p.market, price: p.prices[round + 1] }, "quote" + round);
      if (!round) await p.api("sell", { id: lot.id, price: cost(p, p.prices[1]) });
      else Object.assign(p, { post: post.id, lot: lot.id });
    }
    for (const p of profiles) await trade(p, 0);
    for (const [i, p] of profiles.entries()) {
      const next = profiles[(i + 1) % profiles.length];
      await p.api(
        "post",
        { id: next.market, side: i === 0 || i === 3 ? "NO" : "YES", body: p.opinion },
        "opinion",
      );
    }
    for (const p of profiles) await trade(p, 1);
    for (const [i, p] of profiles.entries()) {
      const next = profiles[(i + 1) % profiles.length];
      await p.api("reply", { id: next.post, body: p.reply });
      await p.api("react", { id: next.post, kind: "like" });
      if (i % 2)
        await profiles[(i + 2) % profiles.length].api("react", { id: p.post, kind: "like" }, "second-like");
    }
    for (const [i, body] of [
      [1, "Cập nhật giữa trận: NO đang ở 48¢. Mình chưa chốt vì đội khách vẫn chỉ để một người ở phía trên."],
      [
        2,
        "Chia sẻ vị thế hiện tại để tiện theo dõi. Mình vào 56¢, giờ là 62¢. Từ đây mình không mua thêm trước khi có lịch giao cụ thể.",
      ],
    ]) {
      const p = profiles[i];
      await p.api(
        "post",
        { id: p.market, side: p.side, shareLot: p.lot, price: cost(p, p.prices[2]), body },
        "snapshot",
      );
    }
  }
  for (const p of profiles) {
    const state = await p.api("read");
    console.log(p.handle, p.address, {
      posts: state.posts.filter((t) => t.author === p.user).length,
      open: state.lots.filter((l) => !l.closed).length,
      copiers: state.copiers.length,
      copied: state.attempts.filter((a) => a.status === "filled").length,
    });
  }
} finally {
  await Promise.all(clients.map((api) => api("logout")));
}
