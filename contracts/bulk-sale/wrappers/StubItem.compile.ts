import { CompilerConfig } from '@ton/blueprint';

// Тестовый стаб TEP-62 итема с семантикой proxy item.fc (ownership_assigned
// с prev_owner только при forward_amount > 0). В прод-сборку не входит.
export const compile: CompilerConfig = {
    lang: 'func',
    targets: ['contracts/stub-item.fc'],
};