// backend/prisma/seed.ts
// Development seed data — creates test users and sample content

import { PrismaClient, UserRole, PostType, AudienceType } from '@prisma/client';
import crypto from 'crypto';

const prisma = new PrismaClient();

const PHONE_HASH_PEPPER = process.env.PHONE_HASH_PEPPER ?? 'dev_pepper_change_in_production_xx';

function hashPhone(phone: string): string {
  return crypto.createHash('sha256').update(phone + PHONE_HASH_PEPPER).digest('hex');
}

async function main(): Promise<void> {
  console.log('🌱 Starting seed...');

  // Clean existing data
  await prisma.notification.deleteMany();
  await prisma.postLike.deleteMany();
  await prisma.postSave.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.follow.deleteMany();
  await prisma.block.deleteMany();
  await prisma.closeFriend.deleteMany();
  await prisma.chatMember.deleteMany();
  await prisma.message.deleteMany();
  await prisma.chat.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.deviceToken.deleteMany();
  await prisma.user.deleteMany();

  console.log('🗑️  Cleared existing data');

  // Create users
  const alice = await prisma.user.create({
    data: {
      phone: '+15550001111',
      phoneHash: hashPhone('+15550001111'),
      username: 'alice_dev',
      displayName: 'Alice Dev',
      bio: 'Frontend developer and coffee addict ☕',
      role: UserRole.USER,
      isPrivate: false,
      isVerified: true,
    },
  });

  const bob = await prisma.user.create({
    data: {
      phone: '+15550002222',
      phoneHash: hashPhone('+15550002222'),
      username: 'bob_dev',
      displayName: 'Bob Dev',
      bio: 'Backend engineer | Open source contributor',
      role: UserRole.USER,
      isPrivate: false,
    },
  });

  const charlie = await prisma.user.create({
    data: {
      phone: '+15550003333',
      phoneHash: hashPhone('+15550003333'),
      username: 'charlie_dev',
      displayName: 'Charlie Dev',
      bio: 'Mobile developer 📱',
      role: UserRole.USER,
      isPrivate: true,
    },
  });

  const admin = await prisma.user.create({
    data: {
      phone: '+15550009999',
      phoneHash: hashPhone('+15550009999'),
      username: 'blendify_admin',
      displayName: 'Blendify Admin',
      role: UserRole.ADMIN,
      isVerified: true,
    },
  });

  console.log('👤 Created users:', [alice.username, bob.username, charlie.username, admin.username]);

  // Create follow relationships
  await prisma.follow.createMany({
    data: [
      { followerId: alice.id, followeeId: bob.id, status: 'ACCEPTED' },
      { followerId: bob.id, followeeId: alice.id, status: 'ACCEPTED' },
      { followerId: alice.id, followeeId: charlie.id, status: 'PENDING' },
    ],
  });

  // Update follower/following counts
  await prisma.user.update({ where: { id: alice.id }, data: { followingCount: 2, followersCount: 1 } });
  await prisma.user.update({ where: { id: bob.id }, data: { followingCount: 1, followersCount: 1 } });

  console.log('🤝 Created follow relationships');

  // Create sample posts
  const post1 = await prisma.post.create({
    data: {
      authorId: alice.id,
      type: PostType.IMAGE,
      caption: 'Hello from Blendify! 🚀 #blendify #launch',
      audience: AudienceType.PUBLIC,
      mediaKeys: ['posts/alice/sample-image-1.jpg'],
      likesCount: 0,
      commentsCount: 0,
    },
  });

  const post2 = await prisma.post.create({
    data: {
      authorId: bob.id,
      type: PostType.TEXT,
      caption: 'Just shipped a new feature. Backend performance improvements incoming 🔥',
      audience: AudienceType.PUBLIC,
      mediaKeys: [],
    },
  });

  await prisma.user.update({ where: { id: alice.id }, data: { postsCount: 1 } });
  await prisma.user.update({ where: { id: bob.id }, data: { postsCount: 1 } });

  console.log('📸 Created posts:', [post1.id, post2.id]);

  // Create a DM chat between alice and bob
  const dmChat = await prisma.chat.create({
    data: {
      type: 'DM',
      createdById: alice.id,
      members: {
        create: [
          { userId: alice.id, role: 'OWNER' },
          { userId: bob.id, role: 'MEMBER' },
        ],
      },
    },
  });

  await prisma.message.create({
    data: {
      chatId: dmChat.id,
      senderId: alice.id,
      content: 'Hey Bob! Welcome to Blendify 👋',
      type: 'TEXT',
    },
  });

  console.log('💬 Created DM chat and messages');

  // Create hashtags
  await prisma.hashtag.createMany({
    data: [
      { tag: 'blendify', postsCount: 1 },
      { tag: 'launch', postsCount: 1 },
    ],
    skipDuplicates: true,
  });

  console.log('✅ Seed complete!');
  console.log('\nDev users:');
  console.log('  Alice:   +15550001111 / @alice_dev');
  console.log('  Bob:     +15550002222 / @bob_dev');
  console.log('  Charlie: +15550003333 / @charlie_dev (private)');
  console.log('  Admin:   +15550009999 / @blendify_admin');
}

main()
  .catch((e) => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
