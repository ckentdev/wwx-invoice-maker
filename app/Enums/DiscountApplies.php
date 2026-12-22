<?php

namespace App\Enums;

enum DiscountApplies: string
{
    case BeforeTax = 'before_tax';
    case AfterTax = 'after_tax';
}
