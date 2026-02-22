import { LanguageModel, Tool } from 'ai';

export interface IAIProvider {
  getModel(): LanguageModel;
  getTools(): Record<string, Tool>;
}
