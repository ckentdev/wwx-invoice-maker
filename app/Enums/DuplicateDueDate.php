<?php

namespace App\Enums;

enum DuplicateDueDate: string
{
    case Recalculate = 'recalculate';
    case Preserve = 'preserve';
}
