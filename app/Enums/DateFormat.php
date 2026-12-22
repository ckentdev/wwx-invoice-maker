<?php

namespace App\Enums;

enum DateFormat: string
{
    case Medium = 'medium';
    case Long = 'long';
    case Iso = 'iso';
    case UsNumeric = 'us_numeric';
    case EuNumeric = 'eu_numeric';
    case DotNumeric = 'dot_numeric';
}
