<?php

namespace App\Enums;

enum CurrencyDisplay: string
{
    case Symbol = 'symbol';
    case NarrowSymbol = 'narrowSymbol';
    case Code = 'code';
}
