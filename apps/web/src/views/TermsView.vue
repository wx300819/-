<script setup lang="ts">
import { RouterLink } from 'vue-router';

/** 协议文案：通用模板，正式上线前需要法务确认（见 docs/01 §D9） */
const sections = [
  {
    id: 'terms',
    title: '用户协议',
    paragraphs: [
      '本网站（以下称"本平台"）由中南大学在校学生自发维护，用于记录与分享校园及周边流浪猫的信息。使用本平台即表示你同意本协议。',
      '你承诺上传的照片、文字、坐标均为本人拍摄或经权利人授权，不侵犯他人著作权、肖像权与隐私权。',
      '你不得上传与流浪猫无关的内容、广告、募捐链接、个人联系方式，不得发布侮辱、歧视、血腥或违法信息。',
      '本平台有权对不符合规范的内容进行下架、隐藏或删除，并视情节限制或封禁账号。',
      '账号仅限本人使用。因你保管不善导致账号被盗用的，损失由你自行承担。',
    ],
  },
  {
    id: 'privacy',
    title: '隐私说明',
    paragraphs: [
      '我们收集的信息：注册所需的手机号或邮箱、加密后的密码、你主动填写的昵称与（选填的）学号、你上传的照片与坐标。',
      '密码使用 bcrypt 单向哈希存储，我们无法看到明文；学号仅管理员可见，公开资料最多显示"已认证 + 入学年份"。',
      '照片上传时，服务器会移除 EXIF 中的 GPS 坐标与设备型号等元数据，避免通过图片泄露拍摄位置。',
      '精确坐标的可见范围：默认仅登录用户可见；你也可以在"我的"里选择"始终模糊 100 米"，此时所有人（包括你自己）只能看到随机偏移后的位置。',
      '我们不会将你的个人信息出售或提供给第三方，除依法配合有权机关调查外不对外披露。',
    ],
  },
  {
    id: 'disclaimer',
    title: '免责声明',
    paragraphs: [
      '本平台展示的猫档案由用户共同维护，可能存在位置偏差、状态过时或信息错误。请勿将其作为救助、领养或医疗决策的唯一依据。',
      '平台不组织、不代收任何形式的捐款。任何以本平台名义发起的募捐均与平台无关，请谨慎甄别。',
      '投喂与救助请在保证自身安全的前提下进行，遵守校园管理规定；因个人行为产生的人身、财产或法律后果由行为人自行承担。',
      '如你认为某条内容侵犯了你的权益，可在对应页面使用"举报"功能，或联系维护团队处理。',
    ],
  },
];
</script>

<template>
  <div class="page terms-page">
    <header class="terms-head">
      <RouterLink to="/register" class="back">← 返回注册</RouterLink>
      <h1>用户协议 · 隐私说明 · 免责声明</h1>
      <p class="text-muted">最近更新：2026 年 11 月 · 正式上线前会由法务复核</p>
    </header>

    <nav class="toc card" aria-label="目录">
      <a v-for="s in sections" :key="s.id" :href="`#${s.id}`">{{ s.title }}</a>
    </nav>

    <section v-for="s in sections" :id="s.id" :key="s.id" class="card stack">
      <h2>{{ s.title }}</h2>
      <p v-for="(p, i) in s.paragraphs" :key="i" class="para">{{ p }}</p>
    </section>

    <p class="text-muted foot">
      本页面为通用模板文案，不构成法律意见；如你是学校相关部门并希望调整表述，请联系维护团队。
    </p>
  </div>
</template>

<style scoped>
.terms-page {
  max-width: 640px;
  width: 100%;
  margin: 0 auto;
}

.terms-head h1 {
  margin: 10px 0 6px;
  font-size: 20px;
  line-height: 1.35;
}

.terms-head p {
  margin: 0;
}

.back {
  font-size: 13px;
  color: var(--c-text-muted);
}

.toc {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 18px;
  padding: 14px 18px;
  font-size: 14px;
}

h2 {
  margin: 0;
  font-size: 16px;
}

.para {
  margin: 0;
  font-size: 14px;
  line-height: 1.8;
  color: var(--c-text-2);
}

.foot {
  text-align: center;
  line-height: 1.7;
  margin: 0 0 8px;
}
</style>
