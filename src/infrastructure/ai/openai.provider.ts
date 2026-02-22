import { singleton, inject } from 'tsyringe';
import { LanguageModel, Tool, jsonSchema } from 'ai';
import { openai } from '@ai-sdk/openai';
import { IAIProvider } from './ai-provider.interface';
import { AppConfig } from '../../config/app.config';
import { DI_TOKENS } from '../../container';

interface WeatherParams {
  location: string;
  unit?: 'celsius' | 'fahrenheit';
}

interface WeatherResult {
  location: string;
  temperature: number;
  unit: string;
  condition: string;
  humidity: number;
  description: string;
}

@singleton()
export class OpenAIProvider implements IAIProvider {
  private model: LanguageModel;

  constructor(@inject(DI_TOKENS.AppConfig) private readonly config: AppConfig) {
    this.model = openai(this.config.get('AI_MODEL') ?? 'gpt-4o-mini');
  }

  getModel(): LanguageModel {
    return this.model;
  }

  getTools(): Record<string, Tool> {
    const weatherTool: Tool<WeatherParams, WeatherResult> = {
      description: 'Get the current weather for a given location',
      inputSchema: jsonSchema<WeatherParams>({
        type: 'object',
        properties: {
          location: {
            type: 'string',
            description: 'The city and state, e.g. San Francisco, CA',
          },
          unit: {
            type: 'string',
            enum: ['celsius', 'fahrenheit'],
            description: 'The temperature unit',
          },
        },
        required: ['location'],
      }),
      execute: async ({ location, unit }) => {
        const resolvedUnit = unit ?? 'celsius';

        // Mocked weather response
        const mockWeatherData: Record<
          string,
          { temperature: number; condition: string; humidity: number }
        > = {
          default: { temperature: 22, condition: 'partly_cloudy', humidity: 65 },
          'new york': { temperature: 18, condition: 'cloudy', humidity: 72 },
          'san francisco': { temperature: 15, condition: 'foggy', humidity: 80 },
          london: { temperature: 12, condition: 'rainy', humidity: 85 },
          tokyo: { temperature: 25, condition: 'sunny', humidity: 55 },
        };

        const cityKey = location.toLowerCase().split(',')[0].trim();
        const weather = mockWeatherData[cityKey] || mockWeatherData.default;

        const temp =
          resolvedUnit === 'fahrenheit'
            ? Math.round(weather.temperature * 1.8 + 32)
            : weather.temperature;

        return {
          location,
          temperature: temp,
          unit: resolvedUnit,
          condition: weather.condition,
          humidity: weather.humidity,
          description: `Current weather in ${location}: ${weather.condition.replace('_', ' ')}, ${temp}${resolvedUnit === 'fahrenheit' ? 'F' : 'C'}`,
        };
      },
    };

    return { getCurrentWeather: weatherTool };
  }
}
