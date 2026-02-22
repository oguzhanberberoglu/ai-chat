export interface Chat {
  id: string;
  userId: string;
  title: string;
  lastMessageAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
