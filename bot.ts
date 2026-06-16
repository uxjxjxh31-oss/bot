import {
  Client,
  GatewayIntentBits,
  Events,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  Colors,
  REST,
  Routes,
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  ButtonInteraction,
  TextChannel,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ModalSubmitInteraction,
  PermissionFlagsBits,
} from "discord.js";
import { logger } from "./lib/logger";

const ADMIN_ROLE_ID = "1516303299324936192";
const BRAND = "ريسبكت قوست";

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

const checkinMap = new Map<string, Date>();
let logChannelId: string | null = null;
let applyLogChannelId: string | null = null;
let streamerLogChannelId: string | null = null;

// ─── نظام الصلاحيات ───────────────────────────────────────────────

const OWNER_ROLE_ID = "1516308710320771152";
const authorizedUsers = new Set<string>();

function getOwnerId(): string | undefined {
  return process.env["BOT_OWNER_ID"] ?? undefined;
}

function isOwner(userId: string): boolean {
  return userId === getOwnerId();
}

function hasOwnerRole(interaction: ChatInputCommandInteraction): boolean {
  const member = interaction.member;
  if (!member) return false;
  if (Array.isArray(member.roles)) return member.roles.includes(OWNER_ROLE_ID);
  return member.roles.cache.has(OWNER_ROLE_ID);
}

function isAuthorized(interaction: ChatInputCommandInteraction): boolean {
  const userId = interaction.user.id;
  const ownerId = getOwnerId();
  const member = interaction.member;
  const roles = member ? (Array.isArray(member.roles) ? member.roles : [...member.roles.cache.keys()]) : [];
  logger.info({ userId, ownerId, OWNER_ROLE_ID, roles }, "فحص صلاحيات");
  return isOwner(userId) || authorizedUsers.has(userId) || hasOwnerRole(interaction);
}

async function denyAccess(interaction: ChatInputCommandInteraction) {
  await interaction.reply({
    content: "❌ ما عندك صلاحية استخدام هذا الأمر.",
    ephemeral: true,
  });
}

// ─── Helpers ──────────────────────────────────────────────────────

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}د ${seconds}ث`;
}

function nowString(): string {
  return new Date().toLocaleString("ar-SA", { dateStyle: "short", timeStyle: "short" });
}

async function sendToChannel(channelId: string | null, message: string, embeds?: EmbedBuilder[]) {
  if (!channelId) return;
  try {
    const channel = await client.channels.fetch(channelId);
    if (channel && channel.isTextBased()) {
      await (channel as TextChannel).send({ content: message, embeds: embeds ?? [] });
    }
  } catch (err) {
    logger.error({ err }, "فشل إرسال الرسالة");
  }
}

// ─── الدخول والخروج ───────────────────────────────────────────────

function buildCheckinEmbed() {
  return new EmbedBuilder()
    .setTitle("🟢 تسجيل الدخول والخروج")
    .setDescription(
      "اضغط **تسجيل دخول** قبل ما تبدأ جلسة الدعم الفني.\n" +
      "اضغط **تسجيل خروج** بعد ما تنهي جلستك.\n\n" +
      "⚠️ لو دخلت رومات الدعم بدون تسجيل دخول راح تنطرد تلقائياً."
    )
    .setColor(Colors.Green)
    .setFooter({ text: `${BRAND} • الدعم الفني | ${nowString()}` });
}

function buildCheckinRow() {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("checkin").setLabel("تسجيل دخول").setEmoji("🟢").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("checkout").setLabel("تسجيل خروج").setEmoji("🔴").setStyle(ButtonStyle.Danger)
  );
}

async function handleCheckin(interaction: ButtonInteraction) {
  checkinMap.set(interaction.user.id, new Date());
  await interaction.reply({ content: "✅ تم تسجيل دخولك بنجاح. يمكنك الآن دخول رومات الدعم.", ephemeral: true });
  await sendToChannel(logChannelId, `<@&${ADMIN_ROLE_ID}>\n🟢 **تسجيل دخول** | <@${interaction.user.id}> (${interaction.user.username})\n🕐 الوقت: ${nowString()}`);
}

async function handleCheckout(interaction: ButtonInteraction) {
  const checkinTime = checkinMap.get(interaction.user.id);
  if (!checkinTime) {
    await interaction.reply({ content: "❌ ما سجلت دخول بعد! اضغط **تسجيل دخول** أولاً.", ephemeral: true });
    return;
  }
  const duration = Date.now() - checkinTime.getTime();
  checkinMap.delete(interaction.user.id);
  await interaction.reply({ content: `✅ تم تسجيل خروجك. مدة مباشرك: ${formatDuration(duration)}`, ephemeral: true });
  await sendToChannel(logChannelId, `<@&${ADMIN_ROLE_ID}>\n🔴 **تسجيل خروج** | <@${interaction.user.id}> (${interaction.user.username})\n🕐 الوقت: ${nowString()}\n⏱️ مدة الجلسة: ${formatDuration(duration)}`);
}

// ─── تقديم إدارة ──────────────────────────────────────────────────

function buildApplyEmbed() {
  return new EmbedBuilder()
    .setTitle("📋 تقديم إدارة")
    .setDescription("هل تبي تنضم لفريق الإدارة؟\n👇 اضغط على الزر أدناه وأجب على الأسئلة")
    .setColor(Colors.Blurple)
    .setFooter({ text: `${BRAND} • الإدارة العليا | ${nowString()}` });
}

function buildApplyRow() {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("apply_admin").setLabel("قدم الآن").setStyle(ButtonStyle.Primary)
  );
}

function buildApplyModal() {
  return new ModalBuilder().setCustomId("apply_modal").setTitle("تقديم إدارة").addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("apply_name").setLabel("اسمك").setStyle(TextInputStyle.Short).setRequired(true)),
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("apply_age").setLabel("عمرك").setStyle(TextInputStyle.Short).setRequired(true)),
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("apply_availability").setLabel("وقت تواجدك").setStyle(TextInputStyle.Short).setRequired(true)),
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("apply_previous").setLabel("هل كنت إداري بسيرفر آخر؟").setStyle(TextInputStyle.Short).setRequired(true)),
    new ActionRowBuilder<TextInputBuilder>().addComponents(new TextInputBuilder().setCustomId("apply_reason").setLabel("ليش تبي تصير إداري؟").setStyle(TextInputStyle.Paragraph).setMaxLength(4000).setRequired(true))
  );
}

async function handleApplyButton(interaction: ButtonInteraction) {
  await interaction.showModal(buildApplyModal());
}

async function handleApplyModal(interaction: ModalSubmitInteraction) {
  await interaction.reply({ content: "✅ تم إرسال تقديمك بنجاح! سيتم مراجعته من قبل الإدارة.", ephemeral: true });
  const embed = new EmbedBuilder()
    .setTitle("📋 تقديم إدارة جديد")
    .setColor(Colors.Blurple)
    .setThumbnail(interaction.user.displayAvatarURL())
    .addFields(
      { name: "👤 المتقدم", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
      { name: "📝 الاسم", value: interaction.fields.getTextInputValue("apply_name"), inline: true },
      { name: "🎂 العمر", value: interaction.fields.getTextInputValue("apply_age"), inline: true },
      { name: "🕐 وقت التواجد", value: interaction.fields.getTextInputValue("apply_availability"), inline: false },
      { name: "🏛️ إداري سابق؟", value: interaction.fields.getTextInputValue("apply_previous"), inline: false },
      { name: "💬 السبب", value: interaction.fields.getTextInputValue("apply_reason"), inline: false }
    )
    .setFooter({ text: `${BRAND} • الإدارة العليا | ${nowString()}` })
    .setTimestamp();
  await sendToChannel(applyLogChannelId ?? logChannelId, `<@&${ADMIN_ROLE_ID}> تقديم إدارة جديد!`, [embed]);
}

// ─── تقديم ستريمر ─────────────────────────────────────────────────

function buildStreamerEmbed() {
  return new EmbedBuilder()
    .setTitle("🎙️ تقديم ستريمر")
    .setDescription(
      "هل أنت ستريمر وتريد الانضمام لعائلتنا؟\n\n" +
      "اضغط على الزر أدناه وأكمل نموذج التقديم.\n" +
      "سيتم مراجعة طلبك من قِبل الإدارة والرد عليك في أقرب وقت."
    )
    .setColor(Colors.Purple)
    .setFooter({ text: `${BRAND} • الإدارة العليا | ${nowString()}` });
}

function buildStreamerRow() {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("apply_streamer").setLabel("تقديم طلب ستريمر").setEmoji("🎙️").setStyle(ButtonStyle.Primary)
  );
}

function buildStreamerModal() {
  return new ModalBuilder().setCustomId("streamer_modal").setTitle("نموذج تقديم ستريمر").addComponents(
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("str_name").setLabel("اسمك").setPlaceholder("اكتب اسمك الكامل أو اسم البث").setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("str_age").setLabel("عمرك").setPlaceholder("كم عمرك؟").setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("str_followers").setLabel("عدد متابعينك").setPlaceholder("مثال: 500 متابع").setStyle(TextInputStyle.Short).setRequired(true)
    ),
    new ActionRowBuilder<TextInputBuilder>().addComponents(
      new TextInputBuilder().setCustomId("str_streams").setLabel("كم بث تسوى أسبوعياً وعلى أي منصة؟").setPlaceholder("مثال: 3 بثوث أسبوعياً على تويتش").setStyle(TextInputStyle.Paragraph).setMaxLength(200).setRequired(true)
    )
  );
}

async function handleStreamerButton(interaction: ButtonInteraction) {
  await interaction.showModal(buildStreamerModal());
}

async function handleStreamerModal(interaction: ModalSubmitInteraction) {
  await interaction.reply({ content: "✅ تم إرسال تقديمك بنجاح! سيتم مراجعته والرد عليك قريباً.", ephemeral: true });
  const embed = new EmbedBuilder()
    .setTitle("🎙️ تقديم ستريمر جديد")
    .setColor(Colors.Purple)
    .setThumbnail(interaction.user.displayAvatarURL())
    .addFields(
      { name: "👤 المتقدم", value: `<@${interaction.user.id}> (${interaction.user.username})`, inline: false },
      { name: "📝 الاسم", value: interaction.fields.getTextInputValue("str_name"), inline: true },
      { name: "🎂 العمر", value: interaction.fields.getTextInputValue("str_age"), inline: true },
      { name: "👥 المتابعين", value: interaction.fields.getTextInputValue("str_followers"), inline: false },
      { name: "📡 جدول البث", value: interaction.fields.getTextInputValue("str_streams"), inline: false }
    )
    .setFooter({ text: `${BRAND} • الإدارة العليا | ${nowString()}` })
    .setTimestamp();
  await sendToChannel(streamerLogChannelId ?? applyLogChannelId ?? logChannelId, `<@&${ADMIN_ROLE_ID}> تقديم ستريمر جديد!`, [embed]);
}

// ─── Commands ─────────────────────────────────────────────────────

async function handleSetupCommand(interaction: ChatInputCommandInteraction) {
  if (!isAuthorized(interaction)) return denyAccess(interaction);
  await interaction.reply({ content: "✅ تم إرسال لوحة التسجيل.", ephemeral: true });
  await interaction.channel?.send({ embeds: [buildCheckinEmbed()], components: [buildCheckinRow()] });
}

async function handleSetlogCommand(interaction: ChatInputCommandInteraction) {
  if (!isAuthorized(interaction)) return denyAccess(interaction);
  logChannelId = interaction.channelId;
  await interaction.reply({ content: "✅ تم تعيين هذه القناة كقناة سجلات الدخول والخروج.", ephemeral: true });
}

async function handleSetupApplyCommand(interaction: ChatInputCommandInteraction) {
  if (!isAuthorized(interaction)) return denyAccess(interaction);
  await interaction.reply({ content: "✅ تم إرسال لوحة تقديم الإدارة.", ephemeral: true });
  await interaction.channel?.send({ embeds: [buildApplyEmbed()], components: [buildApplyRow()] });
}

async function handleSetApplyLogCommand(interaction: ChatInputCommandInteraction) {
  if (!isAuthorized(interaction)) return denyAccess(interaction);
  applyLogChannelId = interaction.channelId;
  await interaction.reply({ content: "✅ تم تعيين هذه القناة لاستقبال تقديمات الإدارة.", ephemeral: true });
}

async function handleSetupStreamerCommand(interaction: ChatInputCommandInteraction) {
  if (!isAuthorized(interaction)) return denyAccess(interaction);
  await interaction.reply({ content: "✅ تم إرسال لوحة تقديم الستريمر.", ephemeral: true });
  await interaction.channel?.send({ embeds: [buildStreamerEmbed()], components: [buildStreamerRow()] });
}

async function handleSetStreamerLogCommand(interaction: ChatInputCommandInteraction) {
  if (!isAuthorized(interaction)) return denyAccess(interaction);
  streamerLogChannelId = interaction.channelId;
  await interaction.reply({ content: "✅ تم تعيين هذه القناة لاستقبال تقديمات الستريمر.", ephemeral: true });
}

async function handleAddUserCommand(interaction: ChatInputCommandInteraction) {
  if (!isOwner(interaction.user.id)) return denyAccess(interaction);
  const target = interaction.options.getUser("user", true);
  authorizedUsers.add(target.id);
  await interaction.reply({ content: `✅ تم إضافة <@${target.id}> للمصرح لهم باستخدام الأوامر.`, ephemeral: true });
}

async function handleRemoveUserCommand(interaction: ChatInputCommandInteraction) {
  if (!isOwner(interaction.user.id)) return denyAccess(interaction);
  const target = interaction.options.getUser("user", true);
  authorizedUsers.delete(target.id);
  await interaction.reply({ content: `✅ تم إزالة <@${target.id}> من المصرح لهم.`, ephemeral: true });
}

async function handleListUsersCommand(interaction: ChatInputCommandInteraction) {
  if (!isOwner(interaction.user.id)) return denyAccess(interaction);
  const ownerId = getOwnerId();
  const list = [`<@${ownerId}> 👑 (المالك)`];
  authorizedUsers.forEach((id) => list.push(`<@${id}>`));
  const embed = new EmbedBuilder()
    .setTitle("👥 المصرح لهم باستخدام الأوامر")
    .setDescription(list.join("\n"))
    .setColor(Colors.Gold)
    .setFooter({ text: `${BRAND} • الإدارة العليا | ${nowString()}` });
  await interaction.reply({ embeds: [embed], ephemeral: true });
}

async function handleHelpCommand(interaction: ChatInputCommandInteraction) {
  if (!isAuthorized(interaction)) return denyAccess(interaction);
  const embed = new EmbedBuilder()
    .setTitle("📖 قائمة الأوامر")
    .setColor(Colors.Gold)
    .addFields(
      { name: "🟢 الدخول والخروج", value: "`/setup` — لوحة التسجيل\n`/setlog` — قناة السجلات" },
      { name: "📋 تقديم إدارة", value: "`/setupapply` — لوحة التقديم\n`/setapplylog` — قناة التقديمات" },
      { name: "🎙️ تقديم ستريمر", value: "`/setupstreamer` — لوحة التقديم\n`/setstreamerlog` — قناة التقديمات" },
      { name: "🔐 الصلاحيات (المالك فقط)", value: "`/adduser` — أضف مستخدم\n`/removeuser` — أزل مستخدم\n`/listusers` — اعرض المصرح لهم" },
      { name: "ℹ️ عام", value: "`/help` — هذه القائمة" }
    )
    .setFooter({ text: `${BRAND} • الإدارة العليا | ${nowString()}` });
  await interaction.reply({ embeds: [embed], ephemeral: true });
}

// ─── Ready & Events ───────────────────────────────────────────────

client.once(Events.ClientReady, async (c) => {
  logger.info({ tag: c.user.tag }, "البوت شغال");

  const ownerId = getOwnerId();
  if (ownerId) logger.info({ ownerId }, "المالك محدد");
  else logger.warn("BOT_OWNER_ID غير موجود — الأوامر غير محمية!");

  const commands = [
    new SlashCommandBuilder().setName("setup").setDescription("أرسل لوحة تسجيل الدخول والخروج في هذه القناة").toJSON(),
    new SlashCommandBuilder().setName("setlog").setDescription("عيّن هذه القناة كقناة سجلات الدخول والخروج").toJSON(),
    new SlashCommandBuilder().setName("setupapply").setDescription("أرسل لوحة تقديم الإدارة في هذه القناة").toJSON(),
    new SlashCommandBuilder().setName("setapplylog").setDescription("عيّن هذه القناة لاستقبال تقديمات الإدارة").toJSON(),
    new SlashCommandBuilder().setName("setupstreamer").setDescription("أرسل لوحة تقديم الستريمر في هذه القناة").toJSON(),
    new SlashCommandBuilder().setName("setstreamerlog").setDescription("عيّن هذه القناة لاستقبال تقديمات الستريمر").toJSON(),
    new SlashCommandBuilder()
      .setName("adduser")
      .setDescription("أضف مستخدم للمصرح لهم (المالك فقط)")
      .addUserOption((o) => o.setName("user").setDescription("المستخدم").setRequired(true))
      
      .toJSON(),
    new SlashCommandBuilder()
      .setName("removeuser")
      .setDescription("أزل مستخدم من المصرح لهم (المالك فقط)")
      .addUserOption((o) => o.setName("user").setDescription("المستخدم").setRequired(true))
      
      .toJSON(),
    new SlashCommandBuilder().setName("listusers").setDescription("اعرض قائمة المصرح لهم (المالك فقط)").toJSON(),
    new SlashCommandBuilder().setName("help").setDescription("اعرض قائمة جميع الأوامر المتاحة").toJSON(),
  ];

  const rest = new REST().setToken(process.env["DISCORD_BOT_TOKEN"]!);
  try {
    await rest.put(Routes.applicationCommands(c.user.id), { body: commands });
    logger.info("تم تسجيل الأوامر");
  } catch (err) {
    logger.error({ err }, "فشل تسجيل الأوامر");
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  if (interaction.isChatInputCommand()) {
    const cmd = interaction.commandName;
    if (cmd === "setup") await handleSetupCommand(interaction);
    else if (cmd === "setlog") await handleSetlogCommand(interaction);
    else if (cmd === "setupapply") await handleSetupApplyCommand(interaction);
    else if (cmd === "setapplylog") await handleSetApplyLogCommand(interaction);
    else if (cmd === "setupstreamer") await handleSetupStreamerCommand(interaction);
    else if (cmd === "setstreamerlog") await handleSetStreamerLogCommand(interaction);
    else if (cmd === "adduser") await handleAddUserCommand(interaction);
    else if (cmd === "removeuser") await handleRemoveUserCommand(interaction);
    else if (cmd === "listusers") await handleListUsersCommand(interaction);
    else if (cmd === "help") await handleHelpCommand(interaction);
  }

  if (interaction.isButton()) {
    if (interaction.customId === "checkin") await handleCheckin(interaction);
    else if (interaction.customId === "checkout") await handleCheckout(interaction);
    else if (interaction.customId === "apply_admin") await handleApplyButton(interaction);
    else if (interaction.customId === "apply_streamer") await handleStreamerButton(interaction);
  }

  if (interaction.isModalSubmit()) {
    if (interaction.customId === "apply_modal") await handleApplyModal(interaction);
    else if (interaction.customId === "streamer_modal") await handleStreamerModal(interaction);
  }
});

export function startBot() {
  const token = process.env["DISCORD_BOT_TOKEN"];
  if (!token) {
    logger.warn("DISCORD_BOT_TOKEN غير موجود — البوت لم يشتغل");
    return;
  }
  client.login(token).catch((err) => {
    logger.error({ err }, "فشل تسجيل الدخول للبوت");
  });
}
