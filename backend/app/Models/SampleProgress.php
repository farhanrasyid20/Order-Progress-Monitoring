<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class SampleProgress extends Model {
    protected $table = 'sample_progress';
    public $timestamps = false;
    protected $guarded = [];
    protected function casts(): array { return ['deadline' => 'date', 'recorded_at' => 'datetime']; }
}
