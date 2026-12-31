<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class MaterialRequest extends Model {
    protected $guarded = [];
    protected function casts(): array { return ['request_date' => 'date']; }
}
