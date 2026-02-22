import 'reflect-metadata';
import 'dotenv/config';
import { PrismaClient, UserTier, MessageRole } from '@prisma/client';

const prisma = new PrismaClient();

async function seed() {
  console.log('Seeding database...');

  // Clean existing data
  await prisma.message.deleteMany();
  await prisma.chat.deleteMany();
  await prisma.user.deleteMany();

  // Create users - one per tier
  const users = await Promise.all([
    prisma.user.create({
      data: {
        email: 'enterprise@example.com',
        name: 'Enterprise User',
        tier: UserTier.ENTERPRISE,
      },
    }),
    prisma.user.create({
      data: {
        email: 'startup@example.com',
        name: 'Startup User',
        tier: UserTier.STARTUP,
      },
    }),
    prisma.user.create({
      data: {
        email: 'individual@example.com',
        name: 'Individual Developer',
        tier: UserTier.INDIVIDUAL,
      },
    }),
  ]);

  console.log(`Created ${users.length} users`);

  // Create chats and messages for each user
  for (const user of users) {
    const chatData = [
      {
        title: 'Weather Assistant Chat',
        messages: [
          { role: MessageRole.USER, content: 'What is the weather like in San Francisco?' },
          {
            role: MessageRole.ASSISTANT,
            content:
              'The weather in San Francisco is currently foggy with a temperature of 15C and humidity at 80%.',
          },
          { role: MessageRole.USER, content: 'How about New York?' },
          {
            role: MessageRole.ASSISTANT,
            content:
              'New York is currently cloudy with a temperature of 18C and humidity at 72%.',
          },
          { role: MessageRole.USER, content: 'Which city is warmer today?' },
          {
            role: MessageRole.ASSISTANT,
            content:
              'New York is warmer today at 18C compared to San Francisco at 15C. However, New York also has higher cloud cover.',
          },
        ],
      },
      {
        title: 'Code Help Chat',
        messages: [
          { role: MessageRole.USER, content: 'How do I implement a binary search in TypeScript?' },
          {
            role: MessageRole.ASSISTANT,
            content:
              'Here is a binary search implementation in TypeScript:\n\nfunction binarySearch(arr: number[], target: number): number {\n  let left = 0;\n  let right = arr.length - 1;\n\n  while (left <= right) {\n    const mid = Math.floor((left + right) / 2);\n    if (arr[mid] === target) return mid;\n    if (arr[mid] < target) left = mid + 1;\n    else right = mid - 1;\n  }\n\n  return -1;\n}',
          },
          { role: MessageRole.USER, content: 'Can you add generic type support?' },
          {
            role: MessageRole.ASSISTANT,
            content:
              'Here is a generic version:\n\nfunction binarySearch<T>(arr: T[], target: T, compare: (a: T, b: T) => number): number {\n  let left = 0;\n  let right = arr.length - 1;\n\n  while (left <= right) {\n    const mid = Math.floor((left + right) / 2);\n    const cmp = compare(arr[mid], target);\n    if (cmp === 0) return mid;\n    if (cmp < 0) left = mid + 1;\n    else right = mid - 1;\n  }\n\n  return -1;\n}',
          },
          { role: MessageRole.USER, content: 'What is the time complexity?' },
          {
            role: MessageRole.ASSISTANT,
            content:
              'Binary search has O(log n) time complexity and O(1) space complexity, making it very efficient for sorted arrays.',
          },
        ],
      },
    ];

    for (const chat of chatData) {
      const createdChat = await prisma.chat.create({
        data: {
          userId: user.id,
          title: chat.title,
          lastMessageAt: new Date(),
        },
      });

      // Create messages with staggered timestamps
      for (let i = 0; i < chat.messages.length; i++) {
        const msg = chat.messages[i];
        await prisma.message.create({
          data: {
            chatId: createdChat.id,
            role: msg.role,
            content: msg.content,
            createdAt: new Date(Date.now() - (chat.messages.length - i) * 60_000),
          },
        });
      }

      console.log(`Created chat "${chat.title}" with ${chat.messages.length} messages for ${user.email}`);
    }
  }

  // Print JWT tokens for testing
  const jwt = require('jsonwebtoken');
  const secret = process.env.JWT_SECRET || 'dev-secret-change-in-production';

  console.log('\n--- Test JWT Tokens ---');
  for (const user of users) {
    const token = jwt.sign(
      { sub: user.id, email: user.email, tier: user.tier.toLowerCase() },
      secret,
      { expiresIn: '30d' },
    );
    console.log(`\n${user.tier} (${user.email}):`);
    console.log(`  User ID: ${user.id}`);
    console.log(`  Token: ${token}`);
  }

  console.log('\nSeeding completed successfully!');
}

seed()
  .catch((error) => {
    console.error('Seeding failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
