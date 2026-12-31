<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Project extends Model {
    public $incrementing = false;
    protected $keyType = 'string';
    protected $guarded = [];
    protected function casts(): array { return ['project_date' => 'date:Y-m-d', 'deadline' => 'date:Y-m-d', 'lock_version' => 'integer']; }
    public function mainData(): HasOne { return $this->hasOne(ProjectMainData::class); }
    public function workflow(): HasOne { return $this->hasOne(ProjectWorkflow::class); }
    public function history(): HasMany { return $this->hasMany(ProcessHistory::class)->orderBy('occurred_at')->orderBy('id'); }
    public function requirements(): HasMany { return $this->hasMany(Requirement::class)->orderBy('sequence')->orderBy('id'); }
    public function materialRequests(): HasMany { return $this->hasMany(MaterialRequest::class)->orderBy('sequence')->orderBy('id'); }
    public function sampleProgress(): HasMany { return $this->hasMany(SampleProgress::class)->orderBy('sequence')->orderBy('id'); }
}
