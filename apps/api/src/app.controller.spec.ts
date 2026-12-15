import { Test, TestingModule } from '@nestjs/testing';
import { getConnectionToken } from '@nestjs/mongoose';
import { ConnectionStates } from 'mongoose';
import { AppController } from './app.controller';

describe('AppController (Unit)', () => {
  let controller: AppController;
  let mockConnection: { readyState: ConnectionStates };

  beforeEach(async () => {
    // Arrange: fake Mongo connection, we only control its readyState
    mockConnection = { readyState: ConnectionStates.connected };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [AppController],
      providers: [{ provide: getConnectionToken(), useValue: mockConnection }],
    }).compile();

    controller = module.get<AppController>(AppController);
  });

  describe('getHealth', () => {
    it('should report ok when the database is connected', () => {
      // Act
      const result = controller.getHealth();

      // Assert
      expect(result.status).toBe('ok');
      expect(result.database).toBe('connected');
    });

    it.each([
      ConnectionStates.disconnected,
      ConnectionStates.connecting,
      ConnectionStates.disconnecting,
    ])('should report degraded when readyState is %s', (state) => {
      // Arrange
      mockConnection.readyState = state;

      // Act
      const result = controller.getHealth();

      // Assert
      expect(result.status).toBe('degraded');
      expect(result.database).toBe('disconnected');
    });

    it('should include uptime and an ISO timestamp', () => {
      // Act
      const result = controller.getHealth();

      // Assert
      expect(Number.isInteger(result.uptimeSeconds)).toBe(true);
      expect(result.uptimeSeconds).toBeGreaterThanOrEqual(0);
      expect(new Date(result.timestamp).toISOString()).toBe(result.timestamp);
    });
  });
});
