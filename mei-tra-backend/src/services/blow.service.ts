import { Injectable } from '@nestjs/common';
import { BlowDeclaration, Team, TrumpType } from '../types/game.types';
import { CardService } from './card.service';
import { IBlowService } from './interfaces/blow-service.interface';
import type { SeatId } from '../types/identity.types';

const MIN_PAIRS = 6;
/** A round has ten fields. */
const MAX_PAIRS = 10;

@Injectable()
export class BlowService implements IBlowService {
  constructor(private readonly cardService: CardService) {}

  isValidDeclaration(
    declaration: { trumpType: TrumpType; numberOfPairs: number },
    currentHighest: BlowDeclaration | null,
  ): boolean {
    if (
      !Number.isInteger(declaration.numberOfPairs) ||
      declaration.numberOfPairs < MIN_PAIRS ||
      declaration.numberOfPairs > MAX_PAIRS
    ) {
      return false;
    }

    if (!currentHighest) {
      return true;
    }

    // If number of pairs is greater, allow the declaration regardless of trump type
    if (declaration.numberOfPairs > currentHighest.numberOfPairs) {
      return true;
    }

    // If same number of pairs, check if trump type is stronger
    if (declaration.numberOfPairs === currentHighest.numberOfPairs) {
      return (
        this.cardService.getTrumpStrength(declaration.trumpType) >
        this.cardService.getTrumpStrength(currentHighest.trumpType)
      );
    }

    return false;
  }

  findHighestDeclaration(declarations: BlowDeclaration[]): BlowDeclaration {
    return declarations.reduce((highest, current) => {
      if (!highest) return current;

      // First compare number of pairs
      if (current.numberOfPairs !== highest.numberOfPairs) {
        return current.numberOfPairs > highest.numberOfPairs
          ? current
          : highest;
      }

      // If same number of pairs, compare trump strengths
      const currentTrumpStrength = this.cardService.getTrumpStrength(
        current.trumpType,
      );
      const highestTrumpStrength = this.cardService.getTrumpStrength(
        highest.trumpType,
      );

      return currentTrumpStrength > highestTrumpStrength ? current : highest;
    });
  }

  createDeclaration(
    seatId: SeatId,
    team: Team,
    trumpType: TrumpType,
    numberOfPairs: number,
  ): BlowDeclaration {
    return {
      seatId,
      team,
      trumpType,
      numberOfPairs,
      timestamp: Date.now(),
    };
  }
}
